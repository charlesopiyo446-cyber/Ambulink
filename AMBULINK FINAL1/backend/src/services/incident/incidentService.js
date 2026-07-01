const db = require('../../config/database');
const auditService = require('../audit/auditService');
const fcmService = require('../notification/fcmService');
const { NotFoundError, ValidationError } = require('../../utils/errorClasses');

const VALID_TYPES = ['accident', 'breakdown', 'medical', 'road_hazard', 'patient_behavior', 'other'];
const VALID_SEVERITIES = ['low', 'medium', 'high', 'critical'];
const VALID_STATUSES = ['reported', 'under_review', 'resolved', 'closed'];

const createIncident = async ({ driverId, tenantId, incident_type, severity = 'medium', request_id, description, latitude, longitude, ambulance_id }) => {
  if (!VALID_TYPES.includes(incident_type)) {
    throw new ValidationError(`incident_type must be one of: ${VALID_TYPES.join(', ')}`);
  }
  if (!VALID_SEVERITIES.includes(severity)) {
    throw new ValidationError(`severity must be one of: ${VALID_SEVERITIES.join(', ')}`);
  }
  if (!description || description.trim().length < 20) {
    throw new ValidationError('description must be at least 20 characters');
  }

  const [ambulance] = await db.query(
    'SELECT id FROM ambulances WHERE id = ? AND tenant_id = ? AND is_active = 1',
    [ambulance_id, tenantId]
  );
  if (!ambulance) throw new NotFoundError('Ambulance not found or does not belong to this tenant');

  const result = await db.query(
    `INSERT INTO incident_reports
      (driver_id, ambulance_id, tenant_id, incident_type, severity, request_id, description, latitude, longitude, incident_time)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW())`,
    [driverId, ambulance_id, tenantId, incident_type, severity, request_id || null, description.trim(), latitude || null, longitude || null]
  );

  await auditService.log({
    actorId: driverId,
    actorRole: 'driver',
    action: 'INCIDENT_REPORTED',
    entityType: 'incident_report',
    entityId: result.insertId,
    metadata: { incident_type, severity, ambulance_id },
  });

  // Notify hospital_admin AND fleet_manager simultaneously (spec Workflow 12)
  notifyIncidentRecipients(tenantId, result.insertId, incident_type, severity, driverId).catch(() => {});

  return getIncidentById(result.insertId, tenantId);
};

const getIncidentById = async (id, tenantId) => {
  const [incident] = await db.query(
    `SELECT ir.*,
       u.full_name AS driver_name,
       a.plate_number AS ambulance_plate
     FROM incident_reports ir
     JOIN users u ON ir.driver_id = u.id
     JOIN ambulances a ON ir.ambulance_id = a.id
     WHERE ir.id = ? AND ir.tenant_id = ?`,
    [id, tenantId]
  );
  if (!incident) throw new NotFoundError('Incident report not found');
  return incident;
};

const listIncidents = async ({ tenantId, driverId, status, incident_type, page = 1, limit = 20 }) => {
  const offset = (page - 1) * limit;
  let where = 'WHERE ir.tenant_id = ?';
  const params = [tenantId];

  if (driverId) { where += ' AND ir.driver_id = ?'; params.push(driverId); }
  if (status) { where += ' AND ir.resolution_status = ?'; params.push(status); }
  if (incident_type) { where += ' AND ir.incident_type = ?'; params.push(incident_type); }

  const incidents = await db.query(
    `SELECT ir.*, u.full_name AS driver_name, a.plate_number AS ambulance_plate
     FROM incident_reports ir
     JOIN users u ON ir.driver_id = u.id
     JOIN ambulances a ON ir.ambulance_id = a.id
     ${where}
     ORDER BY ir.incident_time DESC
     LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const [{ total }] = await db.query(
    `SELECT COUNT(*) AS total FROM incident_reports ir ${where}`,
    params
  );

  return { incidents, total, page, limit, pages: Math.ceil(total / limit) };
};

const updateIncidentStatus = async (id, tenantId, actorId, actorRole, { resolution_status, resolution_notes }) => {
  if (!VALID_STATUSES.includes(resolution_status)) {
    throw new ValidationError(`resolution_status must be one of: ${VALID_STATUSES.join(', ')}`);
  }

  const [incident] = await db.query(
    'SELECT id FROM incident_reports WHERE id = ? AND tenant_id = ?',
    [id, tenantId]
  );
  if (!incident) throw new NotFoundError('Incident report not found');

  const resolvedAt = ['resolved', 'closed'].includes(resolution_status) ? 'NOW()' : 'NULL';

  await db.query(
    `UPDATE incident_reports
     SET resolution_status = ?, resolution_notes = ?, resolved_by = ?,
         resolved_at = ${resolvedAt}, updated_at = NOW()
     WHERE id = ?`,
    [resolution_status, resolution_notes || null, actorId, id]
  );

  await auditService.log({
    actorId,
    actorRole,
    action: 'INCIDENT_STATUS_UPDATED',
    entityType: 'incident_report',
    entityId: id,
    metadata: { resolution_status },
  });

  return getIncidentById(id, tenantId);
};

const getDriverIncidents = async (driverId, tenantId) => {
  return db.query(
    `SELECT ir.*, a.plate_number AS ambulance_plate
     FROM incident_reports ir
     JOIN ambulances a ON ir.ambulance_id = a.id
     WHERE ir.driver_id = ? AND ir.tenant_id = ?
     ORDER BY ir.incident_time DESC
     LIMIT 50`,
    [driverId, tenantId]
  );
};

const notifyIncidentRecipients = async (tenantId, incidentId, incidentType, severity, driverId) => {
  const recipients = await db.query(
    `SELECT id FROM users
     WHERE tenant_id = ? AND role IN ('hospital_admin', 'hospital_sysadmin', 'fleet_manager') AND is_active = 1`,
    [tenantId]
  );
  if (!recipients.length) return;

  const sevLabel = severity === 'critical' ? '🚨 CRITICAL' : severity === 'high' ? '⚠️ High' : severity.charAt(0).toUpperCase() + severity.slice(1);
  const typeLabel = incidentType.replace(/_/g, ' ');

  await fcmService.sendMulticast(recipients.map(r => r.id), {
    notification: {
      title: `Incident Report — ${sevLabel}`,
      body: `${typeLabel.charAt(0).toUpperCase() + typeLabel.slice(1)} incident reported. Review in Incident Reports.`,
    },
    data: { type: 'incident_reported', incidentId: String(incidentId) },
  });
};

module.exports = { createIncident, getIncidentById, listIncidents, updateIncidentStatus, getDriverIncidents };
