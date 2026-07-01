const db = require('../../config/database');
const auditService = require('../audit/auditService');
const wsServer = require('../../websocket/wsServer');
const { NotFoundError, ValidationError, ConflictError } = require('../../utils/errorClasses');

const createAmbulance = async (data) => {
  const { tenantId, plate_number, model, year, capacity, equipment_notes, ambulance_type, fuel_level, insurance_expiry, maintenance_due_date } = data;

  const [existing] = await db.query('SELECT id FROM ambulances WHERE plate_number = ?', [plate_number]);
  if (existing) {
    throw new ConflictError('Ambulance with this plate number already exists');
  }

  const result = await db.query(
    `INSERT INTO ambulances (tenant_id, plate_number, ambulance_type, model, year, capacity, equipment_notes, fuel_level, insurance_expiry, maintenance_due_date, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'offline', NOW())`,
    [tenantId, plate_number, ambulance_type || 'BLS', model, year, capacity || 1, equipment_notes,
     fuel_level !== undefined ? fuel_level : 100, insurance_expiry || null, maintenance_due_date || null]
  );

  await auditService.log({
    actorId: null,
    actorRole: 'hospital_admin',
    action: 'AMBULANCE_CREATED',
    entityType: 'ambulance',
    entityId: result.insertId,
    metadata: { plate_number, ambulance_type: ambulance_type || 'BLS', tenantId },
  });

  return { id: result.insertId, plate_number, ambulance_type: ambulance_type || 'BLS', status: 'offline' };
};

const listAmbulances = async (filters) => {
  const { tenantId, status, page, limit } = filters;
  const offset = (page - 1) * limit;

  let query = 'SELECT a.*, u.full_name as driver_name FROM ambulances a LEFT JOIN users u ON a.current_driver_id = u.id WHERE a.is_active = 1';
  const params = [];

  if (tenantId) {
    query += ' AND a.tenant_id = ?';
    params.push(tenantId);
  }

  if (status) {
    query += ' AND a.status = ?';
    params.push(status);
  }

  query += ' ORDER BY a.created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  const ambulances = await db.query(query, params);

  const countParams = params.slice(0, -2);
  let countQuery = 'SELECT COUNT(*) as total FROM ambulances a WHERE a.is_active = 1';
  if (tenantId) countQuery += ' AND a.tenant_id = ?';
  if (status) countQuery += ' AND a.status = ?';

  const [{ total }] = await db.query(countQuery, countParams);

  return { ambulances, total, page, limit };
};

const getAmbulanceById = async (ambulanceId, tenantId) => {
  let query = 'SELECT a.*, u.full_name as driver_name, u.phone as driver_phone FROM ambulances a LEFT JOIN users u ON a.current_driver_id = u.id WHERE a.id = ? AND a.is_active = 1';
  const params = [ambulanceId];

  if (tenantId) {
    query += ' AND a.tenant_id = ?';
    params.push(tenantId);
  }

  const [ambulance] = await db.query(query, params);
  if (!ambulance) throw new NotFoundError('Ambulance not found');

  return ambulance;
};

const updateAmbulance = async (ambulanceId, tenantId, updates) => {
  const { model, year, capacity, equipment_notes, last_service_date, ambulance_type, fuel_level, insurance_expiry, maintenance_due_date } = updates;

  const fields = [];
  const params = [];

  if (model !== undefined) {
    fields.push('model = ?');
    params.push(model);
  }
  if (year !== undefined) {
    fields.push('year = ?');
    params.push(year);
  }
  if (capacity !== undefined) {
    fields.push('capacity = ?');
    params.push(capacity);
  }
  if (equipment_notes !== undefined) {
    fields.push('equipment_notes = ?');
    params.push(equipment_notes);
  }
  if (last_service_date !== undefined) {
    fields.push('last_service_date = ?');
    params.push(last_service_date);
  }
  if (ambulance_type !== undefined) {
    fields.push('ambulance_type = ?');
    params.push(ambulance_type);
  }
  if (fuel_level !== undefined) {
    fields.push('fuel_level = ?');
    params.push(fuel_level);
  }
  if (insurance_expiry !== undefined) {
    fields.push('insurance_expiry = ?');
    params.push(insurance_expiry);
  }
  if (maintenance_due_date !== undefined) {
    fields.push('maintenance_due_date = ?');
    params.push(maintenance_due_date);
  }

  if (fields.length === 0) {
    throw new ValidationError('No fields to update');
  }

  params.push(ambulanceId);
  if (tenantId) params.push(tenantId);

  let query = `UPDATE ambulances SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ?`;
  if (tenantId) query += ' AND tenant_id = ?';

  await db.query(query, params);

  await auditService.log({
    actorId: null,
    actorRole: 'hospital_admin',
    action: 'AMBULANCE_UPDATED',
    entityType: 'ambulance',
    entityId: ambulanceId,
    metadata: updates,
  });

  return await getAmbulanceById(ambulanceId, tenantId);
};

const deleteAmbulance = async (ambulanceId, tenantId) => {
  let query = 'UPDATE ambulances SET is_active = 0, updated_at = NOW() WHERE id = ?';
  const params = [ambulanceId];

  if (tenantId) {
    query += ' AND tenant_id = ?';
    params.push(tenantId);
  }

  const result = await db.query(query, params);
  if (result.affectedRows === 0) {
    throw new NotFoundError('Ambulance not found');
  }

  await auditService.log({
    actorId: null,
    actorRole: 'hospital_admin',
    action: 'AMBULANCE_DELETED',
    entityType: 'ambulance',
    entityId: ambulanceId,
  });
};

const assignDriver = async (ambulanceId, driverId, tenantId) => {
  let ambQ = 'SELECT * FROM ambulances WHERE id = ?';
  const ambP = [ambulanceId];
  if (tenantId) { ambQ += ' AND tenant_id = ?'; ambP.push(tenantId); }
  const [ambulance] = await db.query(ambQ, ambP);
  if (!ambulance) throw new NotFoundError('Ambulance not found');

  let drvQ = 'SELECT * FROM users WHERE id = ? AND role = "driver"';
  const drvP = [driverId];
  if (tenantId) { drvQ += ' AND tenant_id = ?'; drvP.push(tenantId); }
  const [driver] = await db.query(drvQ, drvP);
  if (!driver) throw new NotFoundError('Driver not found');

  await db.query('UPDATE ambulances SET current_driver_id = ?, updated_at = NOW() WHERE id = ?', [driverId, ambulanceId]);

  await auditService.log({
    actorId: null,
    actorRole: 'hospital_admin',
    action: 'DRIVER_ASSIGNED',
    entityType: 'ambulance',
    entityId: ambulanceId,
    metadata: { driverId },
  });
};

const updateStatus = async (ambulanceId, status) => {
  const validStatuses = ['available', 'en_route', 'transporting', 'maintenance', 'offline'];
  if (!validStatuses.includes(status)) {
    throw new ValidationError('Invalid status');
  }

  // Get driver_id for the broadcast before updating
  const [amb] = await db.query('SELECT current_driver_id FROM ambulances WHERE id = ?', [ambulanceId]);

  await db.query('UPDATE ambulances SET status = ?, updated_at = NOW() WHERE id = ?', [status, ambulanceId]);

  // Broadcast driver/ambulance availability change to all connected clients (fleet managers, admins)
  wsServer.broadcast('driver_status_changed', {
    driverId: amb?.current_driver_id || null,
    ambulanceId,
    status,
    ts: Math.floor(Date.now() / 1000),
  });

  await auditService.log({
    actorId: null,
    actorRole: 'driver',
    action: 'AMBULANCE_STATUS_UPDATED',
    entityType: 'ambulance',
    entityId: ambulanceId,
    metadata: { status },
  });
};

// Ambulances a driver can DEPLOY right now: belong to the tenant, active, not in
// maintenance, and NOT currently held by an active deployment. Keyed on deployment
// STATE, not the volatile `status` column — a just-undeployed unit (status 'offline')
// must reappear as deployable, while a deployed unit (status 'available' or on a trip)
// must NOT show in anyone else's deploy picker (it belongs to its driver, visible via
// GET /deployment/my). This fixes: deploying one unit made the rest vanish and left
// only already-deployed units in the picker. Same row shape as listAmbulances.
const listDeployableAmbulances = async (tenantId) => {
  let query =
    `SELECT a.*, u.full_name AS driver_name
       FROM ambulances a
       LEFT JOIN users u ON a.current_driver_id = u.id
      WHERE a.is_active = 1
        AND a.status <> 'maintenance'
        AND NOT EXISTS (
          SELECT 1 FROM deployments d
          WHERE d.ambulance_id = a.id AND d.status = 'active'
        )`;
  const params = [];
  if (tenantId) { query += ' AND a.tenant_id = ?'; params.push(tenantId); }
  query += ' ORDER BY a.plate_number';
  const ambulances = await db.query(query, params);
  return { ambulances, total: ambulances.length, page: 1, limit: ambulances.length };
};

module.exports = {
  createAmbulance,
  listAmbulances,
  listDeployableAmbulances,
  getAmbulanceById,
  updateAmbulance,
  deleteAmbulance,
  assignDriver,
  updateStatus,
};
