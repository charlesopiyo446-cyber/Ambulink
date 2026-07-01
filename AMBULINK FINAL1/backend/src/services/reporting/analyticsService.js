const db = require('../../config/database');
const redis = require('../../config/redis');

const getFleetUtilization = async (tenantId) => {
  let query = `
    SELECT 
      status,
      COUNT(*) as count
    FROM ambulances
    WHERE is_active = 1
  `;
  const params = [];

  if (tenantId) {
    query += ' AND tenant_id = ?';
    params.push(tenantId);
  }

  query += ' GROUP BY status';

  const statusCounts = await db.query(query, params);

  const total = statusCounts.reduce((sum, item) => sum + item.count, 0);
  const active = statusCounts
    .filter(item => ['available', 'en_route', 'transporting'].includes(item.status))
    .reduce((sum, item) => sum + item.count, 0);

  const utilizationPct = total > 0 ? Math.round((active / total) * 100) : 0;

  return {
    total_ambulances: total,
    active_ambulances: active,
    utilization_pct: utilizationPct,
    by_status: statusCounts,
  };
};

const getLiveRequestsCount = async () => {
  const cacheKey = 'ambulink:analytics:live_requests';
  const cached = await redis.get(cacheKey);

  if (cached) {
    return parseInt(cached);
  }

  const [{ count }] = await db.query(
    `SELECT COUNT(*) as count FROM dispatch_requests 
     WHERE status IN ('pending', 'pending_no_units', 'accepted', 'in_progress', 'transporting')`
  );

  await redis.set(cacheKey, count.toString(), 'EX', 30);

  return count;
};

const getPlatformSummary = async () => {
  const [summary] = await db.query(`
    SELECT 
      (SELECT COUNT(*) FROM tenants WHERE is_active = 1) as total_tenants,
      (SELECT COUNT(*) FROM ambulances WHERE is_active = 1) as total_ambulances,
      (SELECT COUNT(*) FROM users WHERE role = 'driver' AND is_active = 1) as total_drivers,
      (SELECT COUNT(*) FROM dispatch_requests WHERE DATE(created_at) = CURDATE()) as requests_today,
      (SELECT COUNT(*) FROM dispatch_requests WHERE status = 'completed' AND DATE(created_at) = CURDATE()) as completed_today
  `);

  return summary;
};

module.exports = {
  getFleetUtilization,
  getLiveRequestsCount,
  getPlatformSummary,
};
