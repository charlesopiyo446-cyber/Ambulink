const { body, param, query } = require('express-validator');

const register = [
  body('fullName').isString().isLength({ min: 3, max: 150 }).withMessage('Full name must be between 3 and 150 characters'),
  body('phone').isMobilePhone('any').withMessage('Phone number is required and must be valid'),
  body('password').isString().isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('Password must contain uppercase, lowercase, and number'),
  body('role').optional().isIn(['client']).withMessage('Self-registration is for clients only'),
  body('privacyConsent').equals('true').withMessage('Privacy consent is required'),
  body('tenantId').optional().isInt().withMessage('Invalid tenant ID'),
  body('nationalId').optional().isString().isLength({ max: 20 }).withMessage('Invalid national ID'),
  body('age').optional().isInt({ min: 1, max: 120 }).withMessage('Age must be between 1 and 120'),
  body('sex').optional().isIn(['male', 'female', 'other']).withMessage('Sex must be male, female, or other'),
  body('location').optional().isString().isLength({ max: 255 }).withMessage('Location too long'),
  body('emergencyContactName').optional().isString().isLength({ max: 100 }).withMessage('Emergency contact name too long'),
  body('emergencyContactPhone').optional().isMobilePhone('any').withMessage('Invalid emergency contact phone'),
];

const login = [
  body('phone').isMobilePhone('any').withMessage('Invalid phone number'),
  body('password').isString().notEmpty().withMessage('Password is required'),
];

const updateProfile = [
  body('fullName').optional().isString().isLength({ min: 3, max: 150 }).withMessage('Full name must be between 3 and 150 characters'),
  body('age').optional().isInt({ min: 1, max: 120 }).withMessage('Age must be between 1 and 120'),
  body('sex').optional().isIn(['male', 'female', 'other']).withMessage('Sex must be male, female, or other'),
  body('location').optional().isString().isLength({ max: 255 }).withMessage('Location too long'),
  body('bloodGroup').optional().isIn(['A+','A-','B+','B-','AB+','AB-','O+','O-']).withMessage('Invalid blood group'),
  body('allergies').optional().isString().isLength({ max: 1000 }).withMessage('Allergies too long'),
  body('chronicConditions').optional().isString().isLength({ max: 1000 }).withMessage('Chronic conditions too long'),
  body('emergencyContactName').optional().isString().isLength({ max: 100 }).withMessage('Emergency contact name too long'),
  body('emergencyContactPhone').optional().isMobilePhone('any').withMessage('Invalid emergency contact phone'),
];

const adminResetPassword = [
  body('newPassword').isString().isLength({ min: 8 }).withMessage('Password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('Password must contain uppercase, lowercase, and number'),
];

const changePassword = [
  body('currentPassword').isString().notEmpty().withMessage('Current password is required'),
  body('newPassword').isString().isLength({ min: 8 }).withMessage('New password must be at least 8 characters')
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage('Password must contain uppercase, lowercase, and number'),
];

const updateFCMToken = [
  body('fcmToken').isString().notEmpty().withMessage('FCM token is required'),
];

const listUsers = [
  query('role').optional().isString().withMessage('Invalid role'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Invalid limit'),
];

module.exports = {
  register,
  login,
  updateProfile,
  changePassword,
  adminResetPassword,
  updateFCMToken,
  listUsers,
};
