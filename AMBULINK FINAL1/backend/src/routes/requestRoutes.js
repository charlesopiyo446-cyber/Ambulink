const express = require('express');
const requestController = require('../controllers/requestController');
const requestValidator = require('../validators/requestValidator');
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { sosLimiter, authenticatedLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/emergency',
  authenticate,
  rbac(['client', 'dispatcher']),
  sosLimiter,
  requestValidator.emergency,
  validate,
  requestController.createEmergency
);

router.post('/non-emergency',
  authenticate,
  rbac(['client', 'dispatcher']),
  authenticatedLimiter,
  requestValidator.nonEmergency,
  validate,
  requestController.createNonEmergency
);

router.get('/',
  authenticate,
  authenticatedLimiter,
  requestValidator.listRequests,
  validate,
  requestController.listRequests
);

// Map pins: pending/active requests with scene coordinates (for admin/fleet map layers)
// MUST be before /:id to avoid being swallowed by the parameterised route
router.get('/map-pins',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  requestController.getMapPins
);

// Coordination panel: requests that still need more ambulances
// MUST be before /:id for the same reason
router.get('/coordination/pending',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  requestController.getPendingCoordination
);

// Admin approval queue: emergencies awaiting APPROVE RELEASE for this tenant.
// MUST be before /:id so 'approvals' isn't captured as an :id.
router.get('/approvals/pending',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  requestController.getPendingApprovals
);

// NON-EMERGENCY booking: roadworthy ambulances a tenant can assign (with price quote).
router.get('/:id/assignable-ambulances',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'dispatcher', 'super_admin']),
  authenticatedLimiter,
  requestController.getAssignableAmbulances
);

// NON-EMERGENCY booking: assign a chosen ambulance (manual, no escalation).
router.post('/:id/assign-booking',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'dispatcher', 'super_admin']),
  authenticatedLimiter,
  requestController.assignBooking
);

router.get('/:id',
  authenticate,
  authenticatedLimiter,
  requestController.getRequest
);

router.patch('/:id/accept',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  requestValidator.acceptRequest,
  validate,
  requestController.acceptRequest
);

router.patch('/:id/decline',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  requestValidator.declineRequest,
  validate,
  requestController.declineRequest
);

router.patch('/:id/driver-accept',
  authenticate,
  rbac(['driver']),
  authenticatedLimiter,
  requestController.driverAccept
);

router.patch('/:id/driver-decline',
  authenticate,
  rbac(['driver']),
  authenticatedLimiter,
  requestController.driverDecline
);

router.patch('/:id/driver-status',
  authenticate,
  rbac(['driver']),
  authenticatedLimiter,
  requestValidator.updateDriverStatus,
  validate,
  requestController.updateDriverStatus
);

// Driver sets the destination hospital (auto-recommended or manually chosen).
router.patch('/:id/destination',
  authenticate,
  rbac(['driver']),
  authenticatedLimiter,
  requestController.setDestination
);

router.patch('/:id/cancel',
  authenticate,
  authenticatedLimiter,
  requestValidator.cancelRequest,
  validate,
  requestController.cancelRequest
);

router.get('/:id/history',
  authenticate,
  authenticatedLimiter,
  requestController.getRequestHistory
);

// Fleet manager / admin manually dispatches a specific ambulance to a request
router.post('/:id/force-dispatch',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  requestController.forceDispatch
);

// Client submits feedback/rating after trip completion
router.post('/:id/feedback',
  authenticate,
  rbac(['client']),
  authenticatedLimiter,
  requestController.submitFeedback
);

// Dispatcher/admin views client medical data for an active emergency (audit-logged)
router.get('/:id/client-medical',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  requestController.getClientMedicalData
);

module.exports = router;
