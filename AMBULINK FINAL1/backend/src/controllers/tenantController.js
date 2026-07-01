const tenantService = require('../services/tenant/tenantService');
const availabilityService = require('../services/availability/availabilityService');
const { success } = require('../utils/responseFormatter');
const { ValidationError, AuthorizationError } = require('../utils/errorClasses');
const logger = require('../config/logger');

// AVAILABILITY §11/§13 — live availability snapshot (counts vs floors + level).
// Own tenant by default; Super Admin may target any tenant via ?tenantId=.
const getAvailability = async (req, res, next) => {
  try {
    let tenantId = req.user.tenantId;
    if (req.user.role === 'super_admin' && req.query.tenantId) tenantId = parseInt(req.query.tenantId, 10);
    if (!tenantId) throw new ValidationError('No tenant context — specify tenantId');
    const snapshot = await availabilityService.getTenantAvailability(tenantId);
    return res.json(success(snapshot, 'Availability retrieved'));
  } catch (err) { next(err); }
};

// AVAILABILITY §2/§15 — set the tenant's floor policy. Tenant System Admin owns
// their own tenant; Super Admin may target any tenant via body.tenantId.
const updateAvailabilityPolicy = async (req, res, next) => {
  try {
    let tenantId = req.user.tenantId;
    if (req.body.tenantId !== undefined) {
      // Only a Super Admin may target a tenant other than their own.
      if (req.user.role === 'super_admin') tenantId = parseInt(req.body.tenantId, 10);
      else if (Number(req.body.tenantId) !== Number(req.user.tenantId)) {
        throw new AuthorizationError('You can only configure your own tenant');
      }
    }
    if (!tenantId) throw new ValidationError('No tenant context — specify tenantId');
    const tenant = await tenantService.updateAvailabilityPolicy(tenantId, req.body, req.user.id, req.user.role);
    return res.json(success(tenant, 'Availability policy updated'));
  } catch (err) { next(err); }
};

const createTenant = async (req, res, next) => {
  try {
    const createdBy = req.user.id;
    const { name, type, district, region, coverage_radius_km, contact_phone, contact_email, dpo_email, rate_card, service_billing_policy } = req.body;

    const tenant = await tenantService.createTenant({
      name,
      type,
      district,
      region,
      coverage_radius_km,
      contact_phone,
      contact_email,
      dpo_email,
      rate_card,
      service_billing_policy,
      createdBy,
    });

    logger.info('Tenant created', { tenantId: tenant.id, createdBy });

    return res.status(201).json(success(tenant, 'Tenant created', 201));
  } catch (err) {
    next(err);
  }
};

const listTenants = async (req, res, next) => {
  try {
    const { page = 1, limit = 20, type, district } = req.query;

    const tenants = await tenantService.listTenants({
      page: parseInt(page),
      limit: parseInt(limit),
      type,
      district,
    });

    return res.json(success(tenants, 'Tenants retrieved'));
  } catch (err) {
    next(err);
  }
};

const getTenant = async (req, res, next) => {
  try {
    const { id } = req.params;

    const tenant = await tenantService.getTenantById(id);

    return res.json(success(tenant, 'Tenant retrieved'));
  } catch (err) {
    next(err);
  }
};

const updateTenant = async (req, res, next) => {
  try {
    const { id } = req.params;
    const updates = req.body;

    const tenant = await tenantService.updateTenant(id, updates);

    logger.info('Tenant updated', { tenantId: id });

    return res.json(success(tenant, 'Tenant updated'));
  } catch (err) {
    next(err);
  }
};

const deactivateTenant = async (req, res, next) => {
  try {
    const { id } = req.params;

    await tenantService.deactivateTenant(id);

    logger.info('Tenant deactivated', { tenantId: id });

    return res.json(success(null, 'Tenant deactivated'));
  } catch (err) {
    next(err);
  }
};

module.exports = {
  createTenant,
  listTenants,
  getTenant,
  updateTenant,
  getAvailability,
  updateAvailabilityPolicy,
  deactivateTenant,
};
