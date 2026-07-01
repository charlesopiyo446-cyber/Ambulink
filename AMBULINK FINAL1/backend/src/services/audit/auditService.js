const db = require('../../config/database');
const logger = require('../../config/logger');

const log = async ({ actorId, actorRole, action, entityType, entityId, metadata, ipAddress }) => {
  try {
    await db.query(
      `INSERT INTO audit_log 
      (actor_id, actor_role, action, entity_type, entity_id, metadata, ip_address, created_at) 
      VALUES (?, ?, ?, ?, ?, ?, ?, NOW())`,
      [
        actorId,
        actorRole,
        action,
        entityType,
        entityId,
        metadata ? JSON.stringify(metadata) : null,
        ipAddress,
      ]
    );
  } catch (error) {
    logger.error('Audit log error:', error.message);
  }
};

const query = async (filters, limit = 100, offset = 0) => {
  let sql = 'SELECT * FROM audit_log WHERE 1=1';
  const params = [];

  if (filters.actorId) {
    sql += ' AND actor_id = ?';
    params.push(filters.actorId);
  }

  if (filters.action) {
    sql += ' AND action = ?';
    params.push(filters.action);
  }

  if (filters.entityType) {
    sql += ' AND entity_type = ?';
    params.push(filters.entityType);
  }

  if (filters.startDate) {
    sql += ' AND created_at >= ?';
    params.push(filters.startDate);
  }

  if (filters.endDate) {
    sql += ' AND created_at <= ?';
    params.push(filters.endDate);
  }

  sql += ' ORDER BY created_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  return await db.readQuery(sql, params);
};

module.exports = {
  log,
  query,
};
