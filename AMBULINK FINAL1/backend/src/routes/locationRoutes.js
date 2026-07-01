const express = require('express');
const locationController = require('../controllers/locationController');
const locationValidator = require('../validators/locationValidator');
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { locationLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/update',
  authenticate,
  rbac(['driver']),
  locationLimiter,
  locationValidator.updateLocation,
  validate,
  locationController.updateLocation
);

router.post('/client-update',
  authenticate,
  rbac(['client']),
  locationLimiter,
  locationValidator.updateClientLocation,
  validate,
  locationController.updateClientLocation
);

router.get('/ambulance/:id',
  authenticate,
  rbac(['driver', 'hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'client']),
  locationValidator.getAmbulanceLocation,
  validate,
  locationController.getAmbulanceLocation
);

router.get('/fleet',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  locationController.getFleetLocations
);

// Server-side directions proxy (encoded polyline + road distance + ETA).
// Available to any authenticated role that renders a live route/navigation map:
// drivers (NavigationScreen), clients (RequestTrackingScreen), admins & fleet managers.
router.get('/directions',
  authenticate,
  rbac(['driver', 'client', 'hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  locationLimiter,
  locationController.getDirections
);

module.exports = router;
