const express = require('express');
const { body, param } = require('express-validator');
const paymentController = require('../controllers/paymentController');
const authenticate = require('../middleware/auth');
const rbac = require('../middleware/rbac');
const validate = require('../middleware/validate');
const { authenticatedLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/hold',
  authenticate,
  rbac(['client', 'hospital_admin']),
  authenticatedLimiter,
  [
    body('phone').isMobilePhone('any').withMessage('Invalid phone number'),
    body('amount_ugx').isFloat({ min: 0 }).withMessage('Invalid amount'),
    body('requestId').isInt().withMessage('Invalid request ID'),
  ],
  validate,
  paymentController.holdFunds
);

router.post('/release',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin']),
  authenticatedLimiter,
  [
    body('holdId').isString().notEmpty().withMessage('Hold ID is required'),
    body('requestId').isInt().withMessage('Invalid request ID'),
  ],
  validate,
  paymentController.releaseFunds
);

router.post('/refund',
  authenticate,
  rbac(['hospital_admin', 'hospital_sysadmin']),
  authenticatedLimiter,
  [
    body('holdId').isString().notEmpty().withMessage('Hold ID is required'),
    body('requestId').isInt().withMessage('Invalid request ID'),
    body('reason').isString().notEmpty().withMessage('Reason is required'),
  ],
  validate,
  paymentController.refundFunds
);

router.get('/:id',
  authenticate,
  authenticatedLimiter,
  [
    param('id').isInt().withMessage('Invalid payment ID'),
  ],
  validate,
  paymentController.getPayment
);

module.exports = router;
