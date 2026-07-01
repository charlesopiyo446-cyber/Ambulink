const db = require('../config/database');

class Tenant {
  static async findById(id) {
    const [tenant] = await db.query(
      'SELECT * FROM tenants WHERE id = ? AND is_active = 1',
      [id]
    );
    return tenant;
  }

  static async findAll() {
    const tenants = await db.query(
      'SELECT * FROM tenants WHERE is_active = 1 ORDER BY name ASC'
    );
    return tenants;
  }

  static async findByDistrict(district) {
    const tenants = await db.query(
      'SELECT * FROM tenants WHERE district = ? AND is_active = 1 ORDER BY name ASC',
      [district]
    );
    return tenants;
  }

  static async create(tenantData) {
    const { name, type, district, region, coverage_radius_km, contact_phone, contact_email, dpo_email, rate_card, created_by } = tenantData;
    
    const result = await db.query(
      `INSERT INTO tenants (name, type, district, region, coverage_radius_km, contact_phone, contact_email, dpo_email, rate_card, is_active, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, NOW())`,
      [name, type, district, region || 'Northern Uganda', coverage_radius_km, contact_phone, contact_email, dpo_email, rate_card, created_by]
    );

    return { id: result.insertId, name, type };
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
      `UPDATE tenants SET ${fields.join(', ')}, updated_at = NOW() WHERE id = ?`,
      params
    );
  }

  static async deactivate(id) {
    await db.query(
      'UPDATE tenants SET is_active = 0, updated_at = NOW() WHERE id = ?',
      [id]
    );
  }
}

module.exports = Tenant;
