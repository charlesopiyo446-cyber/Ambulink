const bcrypt = require('bcrypt');
const db = require('../../config/database');
const redis = require('../../config/redis');
const otpService = require('./otpService');
const encryptionService = require('../crypto/encryptionService');
const auditService = require('../audit/auditService');
const { ConflictError, NotFoundError, AuthenticationError } = require('../../utils/errorClasses');
const { BCRYPT_COST_FACTOR, REDIS_KEYS } = require('../../config/constants');
const config = require('../../config/env');
const logger = require('../../config/logger');

const createUser = async (userData) => {
  try {
    const [existing] = await db.query(
      'SELECT id FROM users WHERE phone = ?',
      [userData.phone]
    );

    if (existing) {
      throw new ConflictError('Phone number already registered');
    }

    const passwordHash = await bcrypt.hash(userData.password, BCRYPT_COST_FACTOR);

    // Default role to 'client' for public self-registration
    const role = userData.role || 'client';

    const result = await db.query(
      `INSERT INTO users
      (tenant_id, role, full_name, phone, password_hash, national_id, age, sex, location,
       blood_group, allergies, chronic_conditions,
       emergency_contact_name, emergency_contact_phone, privacy_consent, consent_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        userData.tenantId || null,
        role,
        userData.fullName,
        userData.phone,
        passwordHash,
        userData.nationalId || null,
        userData.age || null,
        userData.sex || null,
        userData.location || null,
        userData.bloodGroup || null,
        userData.allergies || null,
        userData.chronicConditions || null,
        userData.emergencyContactName || null,
        userData.emergencyContactPhone || null,
        userData.privacyConsent ? 1 : 0,
      ]
    );

    const userId = result.insertId;

    // Decide whether this account is pre-verified (no OTP step) or must verify:
    //   • skipOtp        → staff accounts created by an admin (always pre-verified)
    //   • client + flag off → public client self-registration when REQUIRE_CLIENT_OTP
    //                          is disabled (the default): auto-verified so the client
    //                          can log in immediately without a token. Safe because the
    //                          public /register route only ever allows role 'client'.
    const autoVerify =
      userData.skipOtp === true ||
      (role === 'client' && !config.auth.requireClientOtp);

    if (autoVerify) {
      await db.query('UPDATE users SET is_verified = 1 WHERE id = ?', [userId]);
      await auditService.log({
        actorId: userId,
        actorRole: role,
        action: 'USER_CREATED',
        entityType: 'user',
        entityId: userId,
        metadata: { phone: userData.phone, autoVerified: true, skipOtp: !!userData.skipOtp },
        ipAddress: null,
      });
      logger.info('User created (pre-verified)', { userId, role });
      return { userId, phone: userData.phone, otpRequired: false, verified: true };
    }

    // Verification required — generate and send the OTP token.
    const otpResult = await otpService.generateOTP(userData.phone);

    await auditService.log({
      actorId: userId,
      actorRole: role,
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: userId,
      metadata: { phone: userData.phone },
      ipAddress: null,
    });

    logger.info('User created', { userId, role });

    return { userId, phone: userData.phone, otpRequired: true, verified: false, _devOtp: otpResult._devOtp };
  } catch (error) {
    logger.error('User creation error:', error.message);
    throw error;
  }
};

const verifyUser = async (userId, otp) => {
  try {
    const verification = await otpService.verifyOTP(userId, otp);

    if (!verification.valid) {
      return { success: false, reason: verification.reason };
    }

    await auditService.log({
      actorId: userId,
      actorRole: null,
      action: 'USER_VERIFIED',
      entityType: 'user',
      entityId: userId,
      metadata: null,
      ipAddress: null,
    });

    logger.info('User verified', { userId });

    return { success: true };
  } catch (error) {
    logger.error('User verification error:', error.message);
    throw error;
  }
};

const getUserById = async (userId) => {
  const [user] = await db.query(
    `SELECT id, tenant_id, role, full_name, phone, national_id, age, sex, location,
            blood_group, allergies, chronic_conditions,
            emergency_contact_name, emergency_contact_phone,
            is_active, is_verified, privacy_consent, consent_at,
            sos_suspended_until, false_alarm_count, created_at
     FROM users WHERE id = ? AND is_active = 1`,
    [userId]
  );

  if (!user) throw new NotFoundError('User not found');
  return user;
};

const updateProfile = async (userId, updates) => {
  const { fullName, age, sex, location, bloodGroup, allergies, chronicConditions, emergencyContactName, emergencyContactPhone } = updates;

  await db.query(
    `UPDATE users SET
      full_name = COALESCE(?, full_name),
      age = COALESCE(?, age),
      sex = COALESCE(?, sex),
      location = COALESCE(?, location),
      blood_group = COALESCE(?, blood_group),
      allergies = COALESCE(?, allergies),
      chronic_conditions = COALESCE(?, chronic_conditions),
      emergency_contact_name = COALESCE(?, emergency_contact_name),
      emergency_contact_phone = COALESCE(?, emergency_contact_phone)
     WHERE id = ?`,
    [
      fullName || null, age || null, sex || null, location || null,
      bloodGroup || null, allergies || null, chronicConditions || null,
      emergencyContactName || null, emergencyContactPhone || null, userId,
    ]
  );

  return getUserById(userId);
};

const adminResetPassword = async (actorId, actorRole, targetUserId, newPassword) => {
  const [target] = await db.query('SELECT id, role, tenant_id FROM users WHERE id = ? AND is_active = 1', [targetUserId]);
  if (!target) throw new NotFoundError('User not found');

  // Permission check: hospital_admin/sysadmin can only reset within their tenant;
  // super_admin can reset anyone
  if (actorRole !== 'super_admin') {
    const [actor] = await db.query('SELECT tenant_id FROM users WHERE id = ?', [actorId]);
    if (!actor || actor.tenant_id !== target.tenant_id) {
      throw new (require('../../utils/errorClasses').AuthorizationError)('Cannot reset password for users outside your tenant');
    }
    // Admins cannot reset super_admin passwords
    if (target.role === 'super_admin') {
      throw new (require('../../utils/errorClasses').AuthorizationError)('Cannot reset super admin password');
    }
  }

  const newHash = await bcrypt.hash(newPassword, BCRYPT_COST_FACTOR);
  await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, targetUserId]);

  // Evict session so the user must re-login with the new password
  await redis.del(`${REDIS_KEYS.SESSION}${targetUserId}`);

  await auditService.log({
    actorId,
    actorRole,
    action: 'ADMIN_PASSWORD_RESET',
    entityType: 'user',
    entityId: targetUserId,
    metadata: { targetRole: target.role },
    ipAddress: null,
  });
};

const changePassword = async (userId, currentPassword, newPassword) => {
  const [user] = await db.query('SELECT password_hash FROM users WHERE id = ?', [userId]);
  if (!user) throw new NotFoundError('User not found');

  const isValid = await bcrypt.compare(currentPassword, user.password_hash);
  if (!isValid) throw new AuthenticationError('Current password is incorrect');

  const newHash = await bcrypt.hash(newPassword, BCRYPT_COST_FACTOR);
  await db.query('UPDATE users SET password_hash = ? WHERE id = ?', [newHash, userId]);

  await auditService.log({
    actorId: userId,
    actorRole: null,
    action: 'PASSWORD_CHANGED',
    entityType: 'user',
    entityId: userId,
    metadata: null,
    ipAddress: null,
  });
};

const updateFCMToken = async (userId, rawToken) => {
  try {
    const { encrypted, iv } = encryptionService.encrypt(rawToken);

    await db.query(
      'UPDATE users SET fcm_token_encrypted = ?, fcm_token_iv = ? WHERE id = ?',
      [Buffer.from(encrypted, 'hex'), Buffer.from(iv, 'hex'), userId]
    );

    logger.info('FCM token updated', { userId });
  } catch (error) {
    logger.error('FCM token update error:', error.message);
    throw error;
  }
};

const listUsers = async ({ tenantId, role, page, limit }) => {
  const offset = (page - 1) * limit;
  const params = [];

  let query = `SELECT id, tenant_id, role, full_name, phone, is_active, is_verified, created_at
               FROM users WHERE 1=1`;

  if (tenantId) {
    query += ' AND tenant_id = ?';
    params.push(tenantId);
  }

  if (role) {
    query += ' AND role = ?';
    params.push(role);
  }

  query += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  const users = await db.query(query, params);

  const countParams = params.slice(0, -2);
  let countQuery = 'SELECT COUNT(*) as total FROM users WHERE 1=1';
  if (tenantId) countQuery += ' AND tenant_id = ?';
  if (role) countQuery += ' AND role = ?';

  const [{ total }] = await db.query(countQuery, countParams);

  return { users, total, page, limit };
};

const exportUserData = async (userId) => {
  const [user] = await db.query(
    `SELECT id, role, full_name, phone, national_id, emergency_contact_name,
            emergency_contact_phone, is_verified, privacy_consent, consent_at, created_at
     FROM users WHERE id = ?`,
    [userId]
  );

  if (!user) throw new NotFoundError('User not found');

  const requests = await db.query(
    'SELECT id, request_type, status, scene_lat, scene_lng, created_at FROM dispatch_requests WHERE client_id = ?',
    [userId]
  );

  return { user, requests };
};

const deleteAccount = async (userId) => {
  await db.query('UPDATE users SET is_active = 0 WHERE id = ?', [userId]);
  await redis.del(`${REDIS_KEYS.SESSION}${userId}`);

  await auditService.log({
    actorId: userId,
    actorRole: null,
    action: 'ACCOUNT_DELETED',
    entityType: 'user',
    entityId: userId,
    metadata: null,
    ipAddress: null,
  });
};

const updateUserAdmin = async (userId, updates) => {
  const fields = [];
  const params = [];

  if (updates.isActive !== undefined) {
    fields.push('is_active = ?');
    params.push(updates.isActive ? 1 : 0);
  }
  if (updates.role) {
    fields.push('role = ?');
    params.push(updates.role);
  }
  if (updates.fullName) {
    fields.push('full_name = ?');
    params.push(updates.fullName);
  }

  if (fields.length === 0) throw new Error('No valid fields to update');

  params.push(userId);
  await db.query(`UPDATE users SET ${fields.join(', ')} WHERE id = ?`, params);

  // Evict session cache immediately when account is deactivated or role changes
  if (updates.isActive === false || updates.isActive === 0 || updates.role) {
    await redis.del(`${REDIS_KEYS.SESSION}${userId}`);
  }

  // Query without is_active filter so deactivated users are still returned
  const [user] = await db.query(
    `SELECT id, tenant_id, role, full_name, phone, is_active, is_verified, created_at FROM users WHERE id = ?`,
    [userId]
  );
  if (!user) throw new NotFoundError('User not found');
  return { ...user, fullName: user.full_name, tenantId: user.tenant_id, isActive: !!user.is_active };
};

const updatePrivacyConsent = async (userId) => {
  await db.query(
    'UPDATE users SET privacy_consent = 1, consent_at = NOW() WHERE id = ?',
    [userId]
  );
};

module.exports = {
  createUser,
  verifyUser,
  getUserById,
  updateProfile,
  updatePrivacyConsent,
  changePassword,
  adminResetPassword,
  updateFCMToken,
  listUsers,
  exportUserData,
  deleteAccount,
  updateUserAdmin,
};
