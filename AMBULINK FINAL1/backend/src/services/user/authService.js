const bcrypt = require('bcrypt');
const db = require('../../config/database');
const redis = require('../../config/redis');
const jwtUtil = require('../../utils/jwt');
const auditService = require('../audit/auditService');
const { AuthenticationError } = require('../../utils/errorClasses');
const { REDIS_KEYS, REDIS_TTL } = require('../../config/constants');
const logger = require('../../config/logger');
const clientSessionService = require('../client/clientSessionService');

/**
 * Normalize a Uganda phone number to +256XXXXXXXXX.
 * Handles both 0XXXXXXXXX and +256XXXXXXXXX input formats.
 */
const normalizePhone = (phone) => {
  const trimmed = phone.trim();
  if (/^0[0-9]{9}$/.test(trimmed)) return '+256' + trimmed.slice(1);
  return trimmed;
};

const MAX_FAILED_ATTEMPTS = 5;
const LOCKOUT_MINUTES = 30;

const login = async (phone, password, ipAddress) => {
  try {
    // Accept both +256XXXXXXXXX and 0XXXXXXXXX — normalize and try both so
    // users who registered before phone normalization was enforced can still log in.
    const normalized = normalizePhone(phone);
    const alternate = normalized.startsWith('+256') ? '0' + normalized.slice(4) : normalized;

    const [user] = await db.query(
      'SELECT * FROM users WHERE (phone = ? OR phone = ?) LIMIT 1',
      [normalized, alternate]
    );

    if (!user) {
      throw new AuthenticationError('Invalid credentials');
    }

    if (!user.is_active) {
      throw new AuthenticationError('Account is inactive or locked');
    }

    // Check temporary lockout
    if (user.locked_until && new Date(user.locked_until) > new Date()) {
      throw new AuthenticationError(`Account temporarily locked. Try again after ${LOCKOUT_MINUTES} minutes.`);
    }

    if (!user.is_verified) {
      throw new AuthenticationError('Account not verified');
    }

    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      const newCount = (user.failed_login_count || 0) + 1;
      if (newCount >= MAX_FAILED_ATTEMPTS) {
        const lockUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
        await db.query(
          'UPDATE users SET failed_login_count = ?, locked_until = ? WHERE id = ?',
          [newCount, lockUntil, user.id]
        );
        await auditService.log({ actorId: user.id, actorRole: user.role, action: 'ACCOUNT_LOCKED', entityType: 'user', entityId: user.id, ipAddress });
        throw new AuthenticationError(`Too many failed attempts. Account locked for ${LOCKOUT_MINUTES} minutes.`);
      }
      await db.query('UPDATE users SET failed_login_count = ? WHERE id = ?', [newCount, user.id]);
      throw new AuthenticationError('Invalid credentials');
    }

    // Successful login — reset lockout state
    await db.query('UPDATE users SET failed_login_count = 0, locked_until = NULL WHERE id = ?', [user.id]);

    const accessToken = jwtUtil.generateAccessToken(user.id, user.role, user.tenant_id);
    const refreshToken = jwtUtil.generateRefreshToken(user.id);

    const refreshTokenHash = await bcrypt.hash(refreshToken, 10);
    await db.query(
      'INSERT INTO refresh_tokens (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 7 DAY))',
      [user.id, refreshTokenHash]
    );

    try {
      const cacheKey = `${REDIS_KEYS.SESSION}${user.id}`;
      await redis.hmset(cacheKey, {
        id: user.id,
        role: user.role,
        tenantId: user.tenant_id || '',
        fullName: user.full_name,
        phone: user.phone,
      });
      await redis.expire(cacheKey, REDIS_TTL.SESSION);
    } catch (redisErr) {
      logger.warn('Redis session cache unavailable, login continues without cache', { userId: user.id });
    }

    await auditService.log({
      actorId: user.id,
      actorRole: user.role,
      action: 'LOGIN',
      entityType: 'user',
      entityId: user.id,
      metadata: null,
      ipAddress,
    });

    logger.info('User logged in', { userId: user.id, role: user.role });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        role: user.role,
        fullName: user.full_name,
        phone: user.phone,
        tenantId: user.tenant_id,
      },
    };
  } catch (error) {
    logger.error('Login error:', error.message);
    throw error;
  }
};

const refreshAccessToken = async (refreshToken) => {
  try {
    const decoded = jwtUtil.verifyToken(refreshToken, 'refresh');

    const [tokenRecord] = await db.query(
      'SELECT * FROM refresh_tokens WHERE user_id = ? AND revoked = 0 AND expires_at > NOW()',
      [decoded.userId]
    );

    if (!tokenRecord) {
      throw new AuthenticationError('Invalid refresh token');
    }

    const isValid = await bcrypt.compare(refreshToken, tokenRecord.token_hash);
    if (!isValid) {
      throw new AuthenticationError('Invalid refresh token');
    }

    const [user] = await db.query(
      'SELECT id, role, tenant_id FROM users WHERE id = ? AND is_active = 1',
      [decoded.userId]
    );

    if (!user) {
      throw new AuthenticationError('User not found');
    }

    const newAccessToken = jwtUtil.generateAccessToken(user.id, user.role, user.tenant_id);

    return { accessToken: newAccessToken };
  } catch (error) {
    logger.error('Token refresh error:', error.message);
    throw error;
  }
};

const logout = async (userId, refreshToken, ipAddress) => {
  try {
    if (refreshToken) {
      const decoded = jwtUtil.verifyToken(refreshToken, 'refresh');
      await db.query(
        'UPDATE refresh_tokens SET revoked = 1 WHERE user_id = ?',
        [decoded.userId]
      );
    }

    const cacheKey = `${REDIS_KEYS.SESSION}${userId}`;
    await redis.del(cacheKey);

    // End client GPS session on logout
    clientSessionService.endSession(userId).catch(() => {});

    await auditService.log({
      actorId: userId,
      actorRole: null,
      action: 'LOGOUT',
      entityType: 'user',
      entityId: userId,
      metadata: null,
      ipAddress,
    });

    logger.info('User logged out', { userId });
  } catch (error) {
    logger.error('Logout error:', error.message);
    throw error;
  }
};

module.exports = {
  login,
  refreshAccessToken,
  logout,
};
