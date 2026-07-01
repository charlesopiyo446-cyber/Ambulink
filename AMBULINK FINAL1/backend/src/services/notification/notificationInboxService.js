const db = require('../../config/database');

const createNotification = async ({ recipientId, recipientRole, tenantId, title, message, notification_type, referenceId, referenceType }) => {
  const result = await db.query(
    `INSERT INTO notifications (recipient_id, recipient_role, tenant_id, title, message, notification_type, reference_id, reference_type)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [recipientId, recipientRole, tenantId || null, title, message, notification_type || 'system', referenceId || null, referenceType || null]
  );
  return result.insertId;
};

const listForRecipient = async (recipientId, { page = 1, limit = 30, unreadOnly = false }) => {
  const offset = (page - 1) * limit;
  let where = 'WHERE recipient_id = ?';
  const params = [recipientId];

  if (unreadOnly) { where += ' AND read_status = 0'; }

  const notifications = await db.query(
    `SELECT * FROM notifications ${where} ORDER BY created_at DESC LIMIT ? OFFSET ?`,
    [...params, limit, offset]
  );

  const [{ total }] = await db.query(`SELECT COUNT(*) AS total FROM notifications ${where}`, params);
  const [{ unread }] = await db.query(
    'SELECT COUNT(*) AS unread FROM notifications WHERE recipient_id = ? AND read_status = 0',
    [recipientId]
  );

  return { notifications, total, unread, page, limit, pages: Math.ceil(total / limit) };
};

const markRead = async (id, recipientId) => {
  await db.query(
    'UPDATE notifications SET read_status = 1 WHERE id = ? AND recipient_id = ?',
    [id, recipientId]
  );
};

const markAllRead = async (recipientId) => {
  await db.query(
    'UPDATE notifications SET read_status = 1 WHERE recipient_id = ? AND read_status = 0',
    [recipientId]
  );
};

module.exports = { createNotification, listForRecipient, markRead, markAllRead };
