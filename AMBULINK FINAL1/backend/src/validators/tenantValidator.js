const { body, param, query } = require('express-validator');

const createTenant = [
  body('name').isString().isLength({ min: 3, max: 150 }).withMessage('Name must be between 3 and 150 characters'),
  body('type').isIn(['hospital', 'independent', 'government']).withMessage('Invalid tenant type'),
  body('district').isString().notEmpty().withMessage('District is required'),
  body('region').optional().isString().withMessage('Invalid region'),
  body('coverage_radius_km').optional().isFloat({ min: 0 }).withMessage('Invalid coverage radius'),
  body('contact_phone').isMobilePhone('any').withMessage('Invalid contact phone'),
  body('contact_email').optional().isEmail().withMessage('Invalid contact email'),
  // Spec §5.7: dpo_email is OPTIONAL (Data Protection Officer email). Validate
  // format only when provided rather than requiring it.
  body('dpo_email').optional({ checkFalsy: true }).isEmail().withMessage('Invalid DPO email'),
  body('rate_card').optional().isJSON().withMessage('Rate card must be valid JSON'),
  // Change Set B: free = this tenant provides the service at no charge.
  body('service_billing_policy').optional().isIn(['free', 'paid']).withMessage('Billing policy must be free or paid'),
];

const updateTenant = [
  param('id').isInt().withMessage('Invalid tenant ID'),
  body('name').optional().isString().isLength({ min: 3, max: 150 }).withMessage('Name must be between 3 and 150 characters'),
  body('coverage_radius_km').optional().isFloat({ min: 0 }).withMessage('Invalid coverage radius'),
  body('contact_phone').optional().isMobilePhone('any').withMessage('Invalid contact phone'),
  body('contact_email').optional().isEmail().withMessage('Invalid contact email'),
  body('dpo_email').optional().isEmail().withMessage('Invalid DPO email'),
  body('rate_card').optional().isJSON().withMessage('Rate card must be valid JSON'),
  body('service_billing_policy').optional().isIn(['free', 'paid']).withMessage('Billing policy must be free or paid'),
  // AVAILABILITY §15 — Super Admin floor override fields.
  body('min_available_ambulances').optional().isInt({ min: 0 }).withMessage('min_available_ambulances must be a non-negative integer'),
  body('min_available_admins').optional().isInt({ min: 0 }).withMessage('min_available_admins must be a non-negative integer'),
  body('availability_warn_threshold').optional().isInt({ min: 0 }).withMessage('availability_warn_threshold must be a non-negative integer'),
  body('availability_policy_enabled').optional().isBoolean().withMessage('availability_policy_enabled must be boolean'),
];

const listTenants = [
  query('type').optional().isString().withMessage('Invalid type'),
  query('district').optional().isString().withMessage('Invalid district'),
  query('page').optional().isInt({ min: 1 }).withMessage('Invalid page number'),
  query('limit').optional().isInt({ min: 1, max: 100 }).withMessage('Invalid limit'),
];

module.exports = {
  createTenant,
  updateTenant,
  listTenants,
};
