const db = require('../config/database');

class Ambulance {
  static async findById(id) {
    const [ambulance] = await db.query(
      'SELECT * FROM ambulances WHERE id = ? AND is_active = 1',
      [id]
    );
    return ambulance;
  }

  static async findByPlateNumber(plateNumber) {
    const [ambulance] = await db.query(
      'SELECT * FROM ambulances WHERE plate_number = ?',
      [plateNumber]
    );
    return ambulance;
  }

  static async findByTenant(tenantId) {
    const ambulances = await db.query(
      'SELECT * FROM ambulances WHERE tenant_id = ? AND is_active = 1 ORDER BY created_at DESC',
      [tenantId]
    );
    return ambulances;
  }

  static async findAvailable(tenantId = null) {
    let query = 'SELECT * FROM ambulances WHERE status = "available" AND is_active = 1';
    const params = [];

    if (tenantId) {
      query += ' AND tenant_id = ?';
      params.push(tenantId);
    }

    const ambulances = await db.query(query, params);
    return ambulances;
  }

  static async updateStatus(id, status) {
    await db.query(
      'UPDATE ambulances SET status = ?, updated_at = NOW() WHERE id = ?',
      [status, id]
    );
  }

  static async assignDriver(id, driverId) {
    await db.query(
      'UPDATE ambulances SET current_driver_id = ?, updated_at = NOW() WHERE id = ?',
      [driverId, id]
    );
  }
}

module.exports = Ambulance;
