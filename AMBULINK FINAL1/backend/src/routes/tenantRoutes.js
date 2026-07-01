const express = require('express');
const tenantController = require('../controllers/tenantController');
const tenantValidator = require('../validators/tenantValidator');
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { authenticatedLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/',
  authenticate,
  rbac(['super_admin']),
  authenticatedLimiter,
  tenantValidator.createTenant,
  validate,
  tenantController.createTenant
);

// All authenticated users can list tenants (clients need this for booking selection)
router.get('/',
  authenticate,
  authenticatedLimiter,
  tenantValidator.listTenants,
  validate,
  tenantController.listTenants
);

// AVAILABILITY §11/§13 — live availability snapshot for own tenant (Super Admin
// may target any via ?tenantId). Declared BEFORE '/:id' so it is not shadowed.
router.get('/availability',
  authenticate,
  rbac(['fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  tenantController.getAvailability
);

// AVAILABILITY §2/§15 — Tenant System Admin sets own tenant's floor policy
// (Super Admin may target any tenant via body.tenantId).
router.patch('/availability-policy',
  authenticate,
  rbac(['hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  tenantController.updateAvailabilityPolicy
);

router.get('/:id',
  authenticate,
  rbac(['super_admin', 'hospital_sysadmin']),
  authenticatedLimiter,
  tenantController.getTenant
);

router.patch('/:id',
  authenticate,
  rbac(['super_admin']),
  authenticatedLimiter,
  tenantValidator.updateTenant,
  validate,
  tenantController.updateTenant
);

router.delete('/:id',
  authenticate,
  rbac(['super_admin']),
  authenticatedLimiter,
  tenantController.deactivateTenant
);

module.exports = router;
