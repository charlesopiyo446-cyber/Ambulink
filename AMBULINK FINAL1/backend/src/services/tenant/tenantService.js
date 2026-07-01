const db = require('../../config/database');
const auditService = require('../audit/auditService');
const { NotFoundError, ConflictError, ValidationError } = require('../../utils/errorClasses');
const logger = require('../../config/logger');

const createTenant = async (data) => {
  const { name, type, district, region, coverage_radius_km, contact_phone, contact_email, dpo_email, rate_card, service_billing_policy, createdBy } = data;

  const [existing] = await db.query(
    'SELECT id FROM tenants WHERE name = ? AND district = ?',
    [name, district]
  );

  if (existing) {
    throw new ConflictError('Tenant with this name already exists in this district');
  }

  // rate_card may arrive already-stringified (validator enforces isJSON() so the
  // web/mobile clients send a JSON string) or as an object — store it as a single
  // JSON encoding either way; stringifying an already-stringified value double-encodes it.
  const rateCardJson = rate_card == null
    ? null
    : (typeof rate_card === 'string' ? rate_card : JSON.stringify(rate_card));

  // Change Set B: explicit billing policy. Default government tenants to 'free',
  // everyone else to 'paid', unless the caller specified one.
  const billingPolicy = (service_billing_policy === 'free' || service_billing_policy === 'paid')
    ? service_billing_policy
    : (type === 'government' ? 'free' : 'paid');

  const result = await db.query(
    `INSERT INTO tenants (name, type, district, region, coverage_radius_km, contact_phone, contact_email, dpo_email, rate_card, service_billing_policy, is_active, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NOW())`,
    [name, type, district, region || 'Northern Uganda', coverage_radius_km, contact_phone, contact_email, dpo_email, rateCardJson, billingPolicy, createdBy]
  );

  await auditService.log({
    actorId: createdBy,
    actorRole: 'super_admin',
    action: 'TENANT_CREATED',
    entityType: 'tenant',
    entityId: result.insertId,
    metadata: { name, type, district },
  });

  logger.info('Tenant created', { tenantId: result.insertId, name });

  return { id: result.insertId, name, type, district };
};

const listTenants = async (filters) => {
  const { page, limit, type, district } = filters;
  const offset = (page - 1) * limit;

  let query = 'SELECT * FROM tenants WHERE is_active = 1';
  const params = [];

  if (type) {
    query += ' AND type = ?';
    params.push(type);
  }

  if (district) {
    query += ' AND district = ?';
    params.push(district);
  }

  query += ' ORDER BY name ASC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  const tenants = await db.query(query, params);

  const countQuery = 'SELECT COUNT(*) as total FROM tenants WHERE is_active = 1' + 
    (type ? ' AND type = ?' : '') + 
    (district ? ' AND district = ?' : '');
  const countParams = [];
  if (type) countParams.push(type);
  if (district) countParams.push(district);

  const [{ total }] = await db.query(countQuery, countParams);

  return { tenants, total, page, limit };
};

const getTenantById = async (tenantId) => {
  const [tenant] = await db.query(
    'SELECT * FROM tenants WHERE id = ? AND is_active = 1',
    [tenantId]
  );

  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  const [{ ambulance_count }] = await db.query(
    'SELECT COUNT(*) as ambulance_count FROM ambulances WHERE tenant_id = ? AND is_active = 1',
    [tenantId]
  );

  const [{ driver_count }] = await db.query(
    'SELECT COUNT(*) as driver_count FROM users WHERE tenant_id = ? AND role = "driver" AND is_active = 1',
    [tenantId]
  );

  return {
    ...tenant,
    ambulance_count,
    driver_count,
  };
};

const updateTenant = async (tenantId, updates) => {
  const [tenant] = await db.query('SELECT * FROM tenants WHERE id = ?', [tenantId]);
  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  const fields = [];
  const params = [];

  const allowedFields = ['name', 'coverage_radius_km', 'contact_phone', 'contact_email', 'dpo_email', 'rate_card', 'service_billing_policy',
    // AVAILABILITY §15 — Super Admin may override any tenant's floor policy here.
    'min_available_ambulances', 'min_available_admins', 'availability_policy_enabled', 'availability_warn_threshold'];

  allowedFields.forEach(field => {
    if (updates[field] !== undefined) {
      if (field === 'rate_card') {
        fields.push('rate_card = ?');
        // Avoid double-encoding when the client already sends a JSON string (validator isJSON()).
        params.push(typeof updates[field] === 'string' ? updates[field] : JSON.stringify(updates[field]));
      } else {
        fields.push(`${field} = ?`);
        params.push(updates[field]);
      }
    }
  });

  if (fields.length === 0) {
    throw new ValidationError('No valid fields to update');
  }

  params.push(tenantId);

  await db.query(
    `UPDATE tenants SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ?`,
    params
  );

  await auditService.log({
    actorId: null,
    actorRole: 'super_admin',
    action: 'TENANT_UPDATED',
    entityType: 'tenant',
    entityId: tenantId,
    metadata: updates,
  });

  logger.info('Tenant updated', { tenantId });

  return await getTenantById(tenantId);
};

/**
 * AVAILABILITY §2/§15 — update a tenant's minimum-availability floor policy.
 * Owned by the Tenant System Admin (own tenant); Super Admin may target any tenant.
 * Validates the four policy fields and audit-logs the change.
 */
const updateAvailabilityPolicy = async (tenantId, updates, actorId, actorRole) => {
  const [tenant] = await db.query('SELECT id FROM tenants WHERE id = ? AND is_active = 1', [tenantId]);
  if (!tenant) throw new NotFoundError('Tenant not found');

  const intFields = ['min_available_ambulances', 'min_available_admins', 'availability_warn_threshold'];
  const fields = [];
  const params = [];

  for (const f of intFields) {
    if (updates[f] !== undefined) {
      const v = parseInt(updates[f], 10);
      if (Number.isNaN(v) || v < 0) throw new ValidationError(`${f} must be a non-negative integer`);
      fields.push(`${f} = ?`);
      params.push(v);
    }
  }
  if (updates.availability_policy_enabled !== undefined) {
    const on = updates.availability_policy_enabled === true || updates.availability_policy_enabled === 1 || updates.availability_policy_enabled === '1' || updates.availability_policy_enabled === 'true';
    fields.push('availability_policy_enabled = ?');
    params.push(on ? 1 : 0);
  }

  if (fields.length === 0) throw new ValidationError('No valid availability-policy fields to update');

  params.push(tenantId);
  await db.query(`UPDATE tenants SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ?`, params);

  await auditService.log({
    actorId, actorRole,
    action: 'TENANT_AVAILABILITY_POLICY_UPDATED',
    entityType: 'tenant',
    entityId: tenantId,
    metadata: updates,
  });

  logger.info('Tenant availability policy updated', { tenantId, actorId, actorRole });
  return await getTenantById(tenantId);
};

const deactivateTenant = async (tenantId) => {
  const [tenant] = await db.query('SELECT * FROM tenants WHERE id = ?', [tenantId]);
  if (!tenant) {
    throw new NotFoundError('Tenant not found');
  }

  await db.query(
    'UPDATE tenants SET is_active = 0, updated_at = NOW() WHERE id = ?',
    [tenantId]
  );

  await auditService.log({
    actorId: null,
    actorRole: 'super_admin',
    action: 'TENANT_DEACTIVATED',
    entityType: 'tenant',
    entityId: tenantId,
  });

  logger.info('Tenant deactivated', { tenantId });
};

module.exports = {
  createTenant,
  listTenants,
  getTenantById,
  updateTenant,
  updateAvailabilityPolicy,
  deactivateTenant,
};
