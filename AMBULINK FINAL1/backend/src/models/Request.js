const db = require('../config/database');

class Request {
  static async findById(id) {
    const [request] = await db.query(
      'SELECT * FROM dispatch_requests WHERE id = ?',
      [id]
    );
    return request;
  }

  static async findByClient(clientId, limit = 20, offset = 0) {
    const requests = await db.query(
      'SELECT * FROM dispatch_requests WHERE client_id = ? ORDER BY created_at DESC LIMIT ? OFFSET ?',
      [clientId, limit, offset]
    );
    return requests;
  }

  static async findByStatus(status, tenantId = null) {
    let query;
    const params = [status];

    if (tenantId) {
      query = `SELECT DISTINCT r.* FROM dispatch_requests r
               JOIN dispatch_assignments da ON da.request_id = r.id AND da.tenant_id = ?
               WHERE r.status = ? ORDER BY r.created_at DESC`;
      params.unshift(tenantId);
    } else {
      query = 'SELECT * FROM dispatch_requests WHERE status = ? ORDER BY created_at DESC';
    }

    const requests = await db.query(query, params);
    return requests;
  }

  static async updateStatus(id, status) {
    await db.query(
      'UPDATE dispatch_requests SET status = ?, updated_at = NOW() WHERE id = ?',
      [status, id]
    );
  }

  static async getActiveRequests(tenantId = null) {
    let query;
    const params = [];

    if (tenantId) {
      query = `SELECT DISTINCT r.* FROM dispatch_requests r
               JOIN dispatch_assignments da ON da.request_id = r.id AND da.tenant_id = ?
               WHERE r.status IN ('pending','pending_no_units','accepted','in_progress','transporting')
               ORDER BY r.created_at ASC`;
      params.push(tenantId);
    } else {
      query = `SELECT * FROM dispatch_requests
               WHERE status IN ('pending','pending_no_units','accepted','in_progress','transporting')
               ORDER BY created_at ASC`;
    }

    const requests = await db.query(query, params);
    return requests;
  }
}

module.exports = Request;
