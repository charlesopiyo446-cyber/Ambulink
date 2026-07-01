const express = require('express');
const { body, param } = require('express-validator');
const ambulanceController = require('../controllers/ambulanceController');
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { authenticatedLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  [
    body('plate_number').isString().notEmpty().withMessage('Plate number is required'),
    body('model').optional().isString().withMessage('Invalid model'),
    body('year').optional().isInt({ min: 1900, max: 2100 }).withMessage('Invalid year'),
    body('capacity').optional().isInt({ min: 1, max: 10 }).withMessage('Invalid capacity'),
    body('equipment_notes').optional().isString().withMessage('Invalid equipment notes'),
    body('tenant_id').optional().isInt().withMessage('Invalid tenant ID'),
  ],
  validate,
  ambulanceController.createAmbulance
);

router.get('/',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'driver', 'super_admin']),
  authenticatedLimiter,
  ambulanceController.listAmbulances
);

router.get('/available',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'driver', 'super_admin']),
  authenticatedLimiter,
  ambulanceController.getAvailableAmbulances
);

router.get('/fleet-health',
  authenticate,
  rbac(['fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  ambulanceController.getFleetHealth
);

router.get('/:id',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'driver', 'super_admin']),
  authenticatedLimiter,
  ambulanceController.getAmbulance
);

router.patch('/:id',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  ambulanceController.updateAmbulance
);

router.delete('/:id',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'super_admin']),
  authenticatedLimiter,
  ambulanceController.deleteAmbulance
);

router.patch('/:id/assign-driver',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  [
    param('id').isInt().withMessage('Invalid ambulance ID'),
    body('driverId').isInt().withMessage('Invalid driver ID'),
  ],
  validate,
  ambulanceController.assignDriver
);

router.patch('/:id/status',
  authenticate,
  rbac(['driver', 'hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin']),
  authenticatedLimiter,
  [
    param('id').isInt().withMessage('Invalid ambulance ID'),
    body('status').isIn(['available', 'reserved', 'busy', 'emergency_active', 'maintenance', 'offline']).withMessage('Invalid status'),
  ],
  validate,
  ambulanceController.updateStatus
);

module.exports = router;
