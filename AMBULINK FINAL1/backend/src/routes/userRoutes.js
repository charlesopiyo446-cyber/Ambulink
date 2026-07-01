const express = require('express');
const userController = require('../controllers/userController');
const userValidator = require('../validators/userValidator');
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const validate = require('../middleware/validate');
const tenantScope = require('../middleware/tenantScope');
const { authenticatedLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.get('/me',
  authenticate,
  authenticatedLimiter,
  userController.getProfile
);

router.patch('/me',
  authenticate,
  authenticatedLimiter,
  userValidator.updateProfile,
  validate,
  userController.updateProfile
);

router.patch('/me/password',
  authenticate,
  authenticatedLimiter,
  userValidator.changePassword,
  validate,
  userController.changePassword
);

router.post('/me/fcm-token',
  authenticate,
  authenticatedLimiter,
  userValidator.updateFCMToken,
  validate,
  userController.updateFCMToken
);

// Admin reachability for emergency alerts — "Call Busy" / Available toggle.
router.get('/me/availability',
  authenticate,
  authenticatedLimiter,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  userController.getAvailability
);
router.patch('/me/availability',
  authenticate,
  authenticatedLimiter,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  userController.setAvailability
);

router.post('/me/privacy-consent',
  authenticate,
  authenticatedLimiter,
  userController.updatePrivacyConsent
);

router.get('/me/data-export',
  authenticate,
  authenticatedLimiter,
  userController.exportData
);

router.delete('/me',
  authenticate,
  authenticatedLimiter,
  userController.deleteAccount
);

router.post('/staff',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  tenantScope,
  authenticatedLimiter,
  userController.createStaff
);

// Admin can reset any staff member's password within their tenant (super_admin resets anyone)
router.patch('/:id/reset-password',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  userValidator.adminResetPassword,
  validate,
  userController.adminResetPassword
);

router.patch('/:id',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  userController.updateUser
);

router.get('/:id',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  userController.getUser
);

router.get('/',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  userValidator.listUsers,
  validate,
  userController.listUsers
);

module.exports = router;
