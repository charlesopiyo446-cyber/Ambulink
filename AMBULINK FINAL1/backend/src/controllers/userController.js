const userService = require('../services/user/userService');
const { success } = require('../utils/responseFormatter');
const logger = require('../config/logger');
const redis = require('../config/redis');
const auditService = require('../services/audit/auditService');
const availabilityService = require('../services/availability/availabilityService');

// Redis flag marking an admin "Busy" (unreachable for emergency alerts). Mirrors
// dispatchEngine's ADMIN_BUSY_KEY. 12 h safety TTL so a forgotten "Busy" auto-clears.
const ADMIN_BUSY_KEY = (userId) => `ambulink:admin:busy:${userId}`;
const ADMIN_BUSY_TTL_S = 12 * 3600;

// Convert a raw DB user row to a clean camelCase object with no duplicate fields
const formatUser = (p) => ({
  id: p.id,
  role: p.role,
  fullName: p.full_name,
  phone: p.phone,
  nationalId: p.national_id || null,
  age: p.age || null,
  sex: p.sex || null,
  location: p.location || null,
  bloodGroup: p.blood_group || null,
  allergies: p.allergies || null,
  chronicConditions: p.chronic_conditions || null,
  emergencyContactName: p.emergency_contact_name || null,
  emergencyContactPhone: p.emergency_contact_phone || null,
  tenantId: p.tenant_id || null,
  isActive: !!p.is_active,
  isVerified: !!p.is_verified,
  privacyConsent: !!p.privacy_consent,
  consentAt: p.consent_at || null,
  createdAt: p.created_at || null,
});

const getProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const profile = await userService.getUserById(userId);

    return res.json(success({ user: formatUser(profile) }, 'Profile retrieved'));
  } catch (err) {
    next(err);
  }
};

const updateProfile = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { fullName, age, sex, location, bloodGroup, allergies, chronicConditions, emergencyContactName, emergencyContactPhone } = req.body;

    const profile = await userService.updateProfile(userId, {
      fullName, age, sex, location, bloodGroup, allergies, chronicConditions,
      emergencyContactName,
      emergencyContactPhone,
    });

    logger.info('Profile updated', { userId });

    return res.json(success({ user: formatUser(profile) }, 'Profile updated'));
  } catch (err) {
    next(err);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body;

    await userService.changePassword(userId, currentPassword, newPassword);

    logger.info('Password changed', { userId });

    return res.json(success(null, 'Password changed successfully'));
  } catch (err) {
    next(err);
  }
};

const updateFCMToken = async (req, res, next) => {
  try {
    const userId = req.user.id;
    const { fcmToken } = req.body;

    await userService.updateFCMToken(userId, fcmToken);

    return res.json(success(null, 'FCM token updated'));
  } catch (err) {
    next(err);
  }
};

const getUser = async (req, res, next) => {
  try {
    const { id } = req.params;

    const user = await userService.getUserById(id);

    return res.json(success(user, 'User retrieved'));
  } catch (err) {
    next(err);
  }
};

const listUsers = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;
    const { role, page = 1, limit = 20 } = req.query;

    const users = await userService.listUsers({
      tenantId,
      role,
      page: parseInt(page),
      limit: parseInt(limit),
    });

    return res.json(success(users, 'Users retrieved'));
  } catch (err) {
    next(err);
  }
};

const exportData = async (req, res, next) => {
  try {
    const userId = req.user.id;

    const data = await userService.exportUserData(userId);

    logger.info('User data exported', { userId });

    return res.json(success(data, 'Data exported'));
  } catch (err) {
    next(err);
  }
};

const deleteAccount = async (req, res, next) => {
  try {
    const userId = req.user.id;

    await userService.deleteAccount(userId);

    logger.info('Account deleted', { userId });

    return res.json(success(null, 'Account deleted'));
  } catch (err) {
    next(err);
  }
};

const updatePrivacyConsent = async (req, res, next) => {
  try {
    const userId = req.user.id;

    await userService.updatePrivacyConsent(userId);

    logger.info('Privacy consent updated', { userId });

    return res.json(success(null, 'Privacy consent recorded'));
  } catch (err) {
    next(err);
  }
};

const adminResetPassword = async (req, res, next) => {
  try {
    const actorId = req.user.id;
    const actorRole = req.user.role;
    const { id: targetUserId } = req.params;
    const { newPassword } = req.body;

    await userService.adminResetPassword(actorId, actorRole, parseInt(targetUserId), newPassword);

    logger.info('Admin password reset', { actorId, targetUserId });

    return res.json(success(null, 'Password reset successfully'));
  } catch (err) {
    next(err);
  }
};

const createStaff = async (req, res, next) => {
  try {
    const { phone, password, fullName, role, nationalId, age, sex, location, emergencyContactName, emergencyContactPhone } = req.body;
    const creatorRole = req.user.role;
    const tenantId = req.user.tenantId;

    // Validate required fields up-front for a clean 400 instead of a DB 500
    if (!fullName || typeof fullName !== 'string' || fullName.trim().length < 3) {
      return next(new (require('../utils/errorClasses').ValidationError)('fullName is required and must be at least 3 characters'));
    }
    if (!phone) {
      return next(new (require('../utils/errorClasses').ValidationError)('phone is required'));
    }
    if (!password) {
      return next(new (require('../utils/errorClasses').ValidationError)('password is required'));
    }
    if (!role) {
      return next(new (require('../utils/errorClasses').ValidationError)('role is required'));
    }

    // Role hierarchy: what each role can create
    const allowedCreations = {
      hospital_admin: ['driver', 'fleet_manager', 'hospital_sysadmin', 'dispatcher', 'report_analyst'],
      hospital_sysadmin: ['driver', 'fleet_manager', 'dispatcher', 'report_analyst'],
      super_admin: ['driver', 'fleet_manager', 'hospital_sysadmin', 'hospital_admin', 'dispatcher', 'report_analyst'],
    };

    if (!allowedCreations[creatorRole]?.includes(role)) {
      return next(new (require('../utils/errorClasses').AuthorizationError)(`${creatorRole} cannot create ${role} accounts`));
    }

    const user = await userService.createUser({
      phone, password, fullName, role,
      tenantId: creatorRole === 'super_admin' ? (req.body.tenantId || null) : tenantId,
      nationalId, age, sex, location,
      emergencyContactName, emergencyContactPhone,
      privacyConsent: true,
      skipOtp: true, // staff accounts pre-verified
    });

    logger.info('Staff account created', { creatorRole, role, phone });

    return res.status(201).json(success({ userId: user.userId, phone: user.phone }, 'Staff account created'));
  } catch (err) {
    next(err);
  }
};

const updateUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const user = await userService.updateUserAdmin(id, updates);

    logger.info('User updated by admin', { targetUserId: id, actorId: req.user.id });

    return res.json(success(user, 'User updated'));
  } catch (err) {
    next(err);
  }
};

// GET /users/me/availability — is this admin currently reachable for emergencies?
const getAvailability = async (req, res, next) => {
  try {
    let busy = null;
    try { busy = await redis.get(ADMIN_BUSY_KEY(req.user.id)); } catch (_) {}
    return res.json(success({ available: !busy }, 'Availability retrieved'));
  } catch (err) { next(err); }
};

// PATCH /users/me/availability { available: boolean }
// available=false → "Busy": emergency alerts skip this admin (covered by colleagues).
const setAvailability = async (req, res, next) => {
  try {
    const available = req.body?.available !== false; // default true unless explicitly false
    const force = req.body?.force === true || req.body?.force === 'true';
    const key = ADMIN_BUSY_KEY(req.user.id);
    let override = null;
    if (available) {
      await redis.del(key);
    } else {
      // AVAILABILITY §5 — minimum-admin floor. Block going Busy if it would leave
      // the tenant below its reachable-admin floor; a Tenant System Admin / Super
      // Admin may override with force (audit-logged). Throws ValidationError → 400.
      override = await availabilityService.assertBusyAllowed(
        req.user.tenantId, req.user.id, { force, actorRole: req.user.role }
      );
      await redis.set(key, '1', ADMIN_BUSY_TTL_S);
    }
    await auditService.log({
      actorId: req.user.id,
      actorRole: req.user.role,
      action: available ? 'ADMIN_AVAILABLE' : (override ? 'ADMIN_BUSY_FLOOR_OVERRIDE' : 'ADMIN_BUSY'),
      entityType: 'user',
      entityId: req.user.id,
      metadata: override ? { floorOverride: override } : undefined,
    }).catch(() => {});
    logger.info('Admin availability updated', { userId: req.user.id, available, override: !!override });
    return res.json(success({ available, override: override || undefined }, 'Availability updated'));
  } catch (err) { next(err); }
};

module.exports = {
  getProfile,
  updateProfile,
  updatePrivacyConsent,
  changePassword,
  adminResetPassword,
  updateFCMToken,
  getUser,
  listUsers,
  exportData,
  deleteAccount,
  updateUser,
  createStaff,
  getAvailability,
  setAvailability,
};
