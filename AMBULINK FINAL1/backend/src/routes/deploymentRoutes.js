const express = require('express');
const router = express.Router();
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const tenantScope = require('../middleware/tenantScope');
const { authenticatedLimiter } = require('../middleware/rateLimiter');
const {
  deployDriver,
  deployDriverByManager,
  undeployDriver,
  getMyDeployment,
  getActiveDeployments,
  getDeploymentHistory,
  getFleetOverview,
} = require('../controllers/deploymentController');

router.use(authenticate, tenantScope, authenticatedLimiter);

// Driver deploys themselves
router.post('/deploy/self', rbac(['driver']), deployDriver);

// Fleet manager / admin deploys a driver remotely
router.post('/deploy/managed', rbac(['fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin']), deployDriverByManager);

// Driver or manager ends a deployment
router.post('/undeploy', rbac(['driver', 'fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin']), undeployDriver);

// Driver checks own deployment status on app startup
router.get('/my', rbac(['driver']), getMyDeployment);

// Fleet manager / admin sees all active deployments
router.get('/active', rbac(['fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin']), getActiveDeployments);

// Deployment history
router.get('/history', rbac(['fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin']), getDeploymentHistory);

// Cross-tenant fleet overview for fleet maps (read-only, all tenants)
router.get('/fleet-overview', rbac(['fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin']), getFleetOverview);

module.exports = router;
