const db = require('../config/database');

class User {
  static async findById(id) {
    const [user] = await db.query(
      'SELECT id, tenant_id, role, full_name, phone, national_id, emergency_contact_name, emergency_contact_phone, is_active, is_verified, privacy_consent, sos_suspended_until, false_alarm_count, created_at FROM users WHERE id = ?',
      [id]
    );
    return user;
  }

  static async findByPhone(phone) {
    const [user] = await db.query(
      'SELECT * FROM users WHERE phone = ?',
      [phone]
    );
    return user;
  }

  static async create(userData) {
    const { tenant_id, role, full_name, phone, password_hash, national_id, emergency_contact_name, emergency_contact_phone, privacy_consent } = userData;
    
    const result = await db.query(
      `INSERT INTO users (tenant_id, role, full_name, phone, password_hash, national_id, emergency_contact_name, emergency_contact_phone, privacy_consent, consent_at, is_active, is_verified, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, NOW(), 1, 0, NOW())`,
      [tenant_id, role, full_name, phone, password_hash, national_id, emergency_contact_name, emergency_contact_phone, privacy_consent]
    );

    return { id: result.insertId, phone, role };
  }

  static async update(id, updates) {
    const fields = [];
    const params = [];

    Object.keys(updates).forEach(key => {
      if (updates[key] !== undefined) {
        fields.push(`${key} = ?`);
        params.push(updates[key]);
      }
    });

    if (fields.length === 0) return;

    params.push(id);
    await db.query(
      `UPDATE users SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ?`,
      params
    );
  }

  static async verify(id) {
    await db.query('UPDATE users SET is_verified = 1, updated_at = NOW() WHERE id = ?', [id]);
  }

  static async incrementFalseAlarms(id) {
    await db.query(
      `UPDATE users SET false_alarm_count = false_alarm_count + 1,
       sos_suspended_until = IF(false_alarm_count >= 2, DATE_ADD(NOW(), INTERVAL 24 HOUR), NULL),
       updated_at = NOW()
       WHERE id = ?`,
      [id]
    );
  }
}

module.exports = User;
