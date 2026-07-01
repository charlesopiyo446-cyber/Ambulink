const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const validate = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimiter');

const router = express.Router();

router.post('/register',
  authLimiter,
  [
    body('fullName').notEmpty().withMessage('Full name is required'),
    body('phone')
      .customSanitizer(v => (typeof v === 'string' ? v.replace(/[\s\-().]/g, '') : v))
      .matches(/^\+?[0-9]{7,15}$/).withMessage('Phone number is required'),
    body('password').isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
      .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('Password must contain uppercase, lowercase, and number'),
    body('role').optional().isIn(['client']).withMessage('Self-registration is for clients only'),
    body('privacyConsent').equals('true').withMessage('Privacy consent required'),
    body('age').optional().isInt({ min: 1, max: 120 }).withMessage('Age must be between 1 and 120'),
    body('sex').optional().isIn(['male', 'female', 'other']).withMessage('Sex must be male, female, or other'),
    body('location').optional().isString().isLength({ max: 255 }).withMessage('Location too long'),
    body('nationalId').optional().isString().isLength({ max: 20 }).withMessage('National ID too long'),
    body('bloodGroup').optional().isIn(['A+','A-','B+','B-','AB+','AB-','O+','O-']).withMessage('Invalid blood group'),
    body('allergies').optional().isString().isLength({ max: 1000 }).withMessage('Allergies too long'),
    body('chronicConditions').optional().isString().isLength({ max: 1000 }).withMessage('Chronic conditions too long'),
    body('emergencyContactName').optional().isString().isLength({ max: 150 }).withMessage('Emergency contact name too long'),
    body('emergencyContactPhone').optional().matches(/^\+?[0-9]{7,15}$/).withMessage('Invalid emergency contact phone'),
  ],
  validate,
  authController.register
);

router.post('/login',
  authLimiter,
  [
    body('phone')
      .customSanitizer(v => (typeof v === 'string' ? v.replace(/[\s\-().]/g, '') : v))
      .matches(/^\+?[0-9]{7,15}$/).withMessage('Invalid phone number'),
    body('password').notEmpty().withMessage('Password is required'),
  ],
  validate,
  authController.login
);

router.post('/verify-otp',
  authLimiter,
  [
    body('userId').isInt().withMessage('Invalid user ID'),
    body('otp').isLength({ min: 6, max: 6 }).withMessage('OTP must be 6 digits'),
  ],
  validate,
  authController.verifyOTP
);

router.post('/refresh',
  [
    body('refreshToken').notEmpty().withMessage('Refresh token required'),
  ],
  validate,
  authController.refreshToken
);

router.post('/logout',
  authController.logout
);

router.post('/resend-otp',
  authLimiter,
  [
    body('phone').matches(/^\+?[0-9]{7,15}$/).withMessage('Invalid phone number'),
  ],
  validate,
  authController.resendOTP
);

module.exports = router;
