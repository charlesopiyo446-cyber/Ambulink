const express = require('express');
const auth = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const incidentController = require('../controllers/incidentController');

const router = express.Router();

const FLEET_ADMIN = ['fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin'];
const DRIVER_AND_UP = ['driver', ...FLEET_ADMIN];

// Driver submits a new incident report
router.post('/', auth, rbac(['driver']), incidentController.createIncident);

// List incidents (driver sees own; fleet/admin see all in tenant)
router.get('/', auth, rbac(DRIVER_AND_UP), incidentController.listIncidents);

// Get single incident
router.get('/:id', auth, rbac(DRIVER_AND_UP), incidentController.getIncident);

// Update resolution status (fleet manager / admin only)
router.patch('/:id/status', auth, rbac(FLEET_ADMIN), incidentController.updateStatus);

module.exports = router;
