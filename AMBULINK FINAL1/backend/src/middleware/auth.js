const jwt = require('jsonwebtoken');
const config = require('../config/env');
const redis = require('../config/redis');
const db = require('../config/database');
const logger = require('../config/logger');
const { AuthenticationError } = require('../utils/errorClasses');

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new AuthenticationError('No token provided');
    }

    const token = authHeader.substring(7);
    
    const decoded = jwt.verify(token, config.jwt.publicKey, {
      algorithms: ['RS256'],
      issuer: config.jwt.issuer,
    });

    const cacheKey = `ambulink:session:${decoded.userId}`;
    let userData = await redis.hgetall(cacheKey);

    if (!userData || !userData.role) {
      const [user] = await db.query(
        'SELECT id, role, tenant_id, full_name, phone, is_active, is_verified FROM users WHERE id = ?',
        [decoded.userId]
      );

      if (!user) {
        throw new AuthenticationError('User not found');
      }

      if (!user.is_active || !user.is_verified) {
        throw new AuthenticationError('Account inactive or unverified');
      }

      userData = {
        id: user.id,
        role: user.role,
        tenantId: user.tenant_id,
        fullName: user.full_name,
        phone: user.phone,
      };

      await redis.hmset(cacheKey, userData);
      await redis.expire(cacheKey, 900);
    }

    req.user = {
      id: parseInt(userData.id),
      role: userData.role,
      tenantId: userData.tenantId ? parseInt(userData.tenantId) : null,
      fullName: userData.fullName,
      phone: userData.phone,
    };

    // Super-admin tenant-context impersonation. When a super_admin sends the
    // `x-act-as-tenant` header (set by the web/mobile tenant switcher), scope this
    // request to that tenant: every controller that reads req.user.tenantId then
    // operates inside the chosen tenant, giving the SA full access to that tenant's
    // data and functions. With no header the SA stays in the global (null tenant)
    // view. Only super_admin may impersonate; the header is ignored for all others.
    if (req.user.role === 'super_admin') {
      const actHeader = req.headers['x-act-as-tenant'];
      const actId = actHeader != null ? parseInt(actHeader, 10) : NaN;
      if (Number.isInteger(actId) && actId > 0) {
        req.user.actingTenantId = actId;
        req.user.tenantId = actId;
        req.user.isSuperAdmin = true;
      }
    }

    next();
  } catch (error) {
    if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
      return next(new AuthenticationError('Invalid or expired token'));
    }
    next(error);
  }
};

module.exports = authenticate;
