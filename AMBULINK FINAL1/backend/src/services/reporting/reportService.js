const db = require('../../config/database');
const { ValidationError } = require('../../utils/errorClasses');

const getDispatchMetrics = async (tenantId, startDate, endDate) => {
  const params = [];
  let fromClause = 'FROM dispatch_requests r';
  let whereClause = 'WHERE 1=1';

  if (tenantId) {
    fromClause += ' JOIN dispatch_assignments da ON da.request_id = r.id AND da.tenant_id = ?';
    params.push(tenantId);
  }

  if (startDate) {
    whereClause += ' AND r.created_at >= ?';
    params.push(startDate);
  }

  if (endDate) {
    whereClause += ' AND r.created_at <= ?';
    params.push(endDate);
  }

  const query = `
    SELECT
      COUNT(DISTINCT r.id) as total_requests,
      SUM(CASE WHEN r.status = 'completed' THEN 1 ELSE 0 END) as completed_requests,
      SUM(CASE WHEN r.status IN ('cancelled','cancelled_admin') THEN 1 ELSE 0 END) as cancelled_requests,
      SUM(CASE WHEN r.status = 'failed' THEN 1 ELSE 0 END) as failed_requests,
      AVG(r.response_time_s) as avg_response_time_s,
      AVG(CASE WHEN r.status = 'completed' THEN TIMESTAMPDIFF(SECOND, r.created_at, r.delivery_at) END) as avg_total_time_s
    ${fromClause} ${whereClause}
  `;

  const [metrics] = await db.query(query, params);

  const slaLimit = 600;
  const slaCompliance = metrics.avg_response_time_s <= slaLimit ? 100 : 
    Math.round((1 - (metrics.avg_response_time_s - slaLimit) / slaLimit) * 100);

  return {
    ...metrics,
    sla_compliance_pct: Math.max(0, slaCompliance),
  };
};

const getDriverPerformance = async (driverId, startDate, endDate) => {
  let query = `
    SELECT
      COUNT(*) as total_assignments,
      SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as trips_completed,
      SUM(CASE WHEN status = 'declined' THEN 1 ELSE 0 END) as trips_declined,
      AVG(CASE WHEN accepted_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, notified_at, accepted_at) END) as avg_acceptance_time_s,
      AVG(actual_duration_s) as avg_trip_duration_s
    FROM dispatch_assignments
    WHERE driver_id = ?
  `;
  const params = [driverId];

  if (startDate) {
    query += ' AND notified_at >= ?';
    params.push(startDate);
  }

  if (endDate) {
    query += ' AND notified_at <= ?';
    params.push(endDate);
  }

  const [performance] = await db.query(query, params);

  // Avg rating from client feedback
  let ratingQuery = 'SELECT AVG(rating) as avg_rating, COUNT(*) as total_ratings FROM feedback_ratings WHERE driver_id = ?';
  const ratingParams = [driverId];
  if (startDate) { ratingQuery += ' AND created_at >= ?'; ratingParams.push(startDate); }
  if (endDate) { ratingQuery += ' AND created_at <= ?'; ratingParams.push(endDate); }
  const [ratingRow] = await db.query(ratingQuery, ratingParams);

  // Incident frequency
  let incidentQuery = 'SELECT COUNT(*) as incident_count FROM incident_reports WHERE driver_id = ?';
  const incidentParams = [driverId];
  if (startDate) { incidentQuery += ' AND created_at >= ?'; incidentParams.push(startDate); }
  if (endDate) { incidentQuery += ' AND created_at <= ?'; incidentParams.push(endDate); }
  const [incidentRow] = await db.query(incidentQuery, incidentParams);

  const tripsCompleted = performance.trips_completed || 0;
  const acceptanceRate = performance.total_assignments > 0
    ? Math.round((tripsCompleted / performance.total_assignments) * 100)
    : 0;
  const rejectionRate = performance.total_assignments > 0
    ? Math.round(((performance.trips_declined || 0) / performance.total_assignments) * 100)
    : 0;
  const incidentsPer100 = tripsCompleted > 0
    ? Math.round(((incidentRow.incident_count || 0) / tripsCompleted) * 100 * 10) / 10
    : 0;

  return {
    ...performance,
    acceptance_rate_pct: acceptanceRate,
    rejection_rate_pct: rejectionRate,
    avg_rating: ratingRow.avg_rating ? Math.round(ratingRow.avg_rating * 10) / 10 : null,
    total_ratings: ratingRow.total_ratings || 0,
    incident_count: incidentRow.incident_count || 0,
    incidents_per_100_trips: incidentsPer100,
  };
};

const getSLAViolations = async (tenantId, startDate, endDate) => {
  let query = `
    SELECT 
      violation_type,
      severity,
      COUNT(*) as count,
      AVG(response_time_s) as avg_response_time_s
    FROM sla_violations
    WHERE 1=1
  `;
  const params = [];

  if (tenantId) {
    query += ' AND tenant_id = ?';
    params.push(tenantId);
  }

  if (startDate) {
    query += ' AND created_at >= ?';
    params.push(startDate);
  }

  if (endDate) {
    query += ' AND created_at <= ?';
    params.push(endDate);
  }

  query += ' GROUP BY violation_type, severity ORDER BY severity DESC, count DESC';

  const violations = await db.query(query, params);

  return violations;
};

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

const exportReport = async (options) => {
  const { tenantId, reportType, format, startDate, endDate } = options;

  let data;
  switch (reportType) {
    case 'dispatch':
      data = await getDispatchMetrics(tenantId, startDate, endDate);
      break;
    case 'fleet':
      data = await getFleetUtilization(tenantId);
      break;
    case 'sla':
      data = await getSLAViolations(tenantId, startDate, endDate);
      break;
    default:
      throw new ValidationError('Invalid report type. Allowed: dispatch, fleet, sla');
  }

  if (format === 'csv') {
    return convertToCSV(data);
  } else if (format === 'pdf') {
    return convertToPDF(data, reportType);
  }

  throw new ValidationError('Invalid format. Allowed: csv, pdf');
};

function convertToCSV(data) {
  if (Array.isArray(data)) {
    if (data.length === 0) return '';
    const headers = Object.keys(data[0]).join(',');
    const rows = data.map(row => Object.values(row).join(',')).join('\n');
    return `${headers}\n${rows}`;
  } else {
    const headers = Object.keys(data).join(',');
    const values = Object.values(data).join(',');
    return `${headers}\n${values}`;
  }
}

function convertToPDF(data, reportType) {
  return Buffer.from(`PDF Report: ${reportType}\n${JSON.stringify(data, null, 2)}`);
}

const getDashboardMetrics = async (tenantId) => {
  const af = tenantId ? [tenantId] : [];
  const tenantJoin = tenantId
    ? 'JOIN dispatch_assignments da ON da.request_id = r.id AND da.tenant_id = ?'
    : '';
  const tp = tenantId ? [tenantId] : [];

  const [[pending], [active], [available], todayRows, recentRows, statusRows] = await Promise.all([
    db.query(
      `SELECT COUNT(DISTINCT r.id) as c FROM dispatch_requests r ${tenantJoin} WHERE r.status = 'pending'`,
      tp
    ),
    db.query(
      `SELECT COUNT(DISTINCT r.id) as c FROM dispatch_requests r ${tenantJoin} WHERE r.status IN ('accepted','in_progress','transporting')`,
      tp
    ),
    db.query(
      `SELECT COUNT(*) as c FROM ambulances WHERE status = 'available' AND is_active = 1${tenantId ? ' AND tenant_id = ?' : ''}`,
      af
    ),
    db.query(
      `SELECT COUNT(DISTINCT r.id) as total,
              AVG(r.response_time_s) as avg_rt,
              SUM(CASE WHEN r.response_time_s <= 600 THEN 1 ELSE 0 END) as within_sla
       FROM dispatch_requests r ${tenantJoin} WHERE DATE(r.created_at) = CURDATE()`,
      tp
    ),
    db.query(
      `SELECT DISTINCT r.id, r.status, r.emergency_type, r.created_at
       FROM dispatch_requests r ${tenantJoin} WHERE 1=1
       ORDER BY r.created_at DESC LIMIT 10`,
      tp
    ),
    db.query(
      `SELECT status, COUNT(*) as c FROM ambulances WHERE is_active = 1${tenantId ? ' AND tenant_id = ?' : ''} GROUP BY status`,
      af
    ),
  ]);

  const t = todayRows[0];
  const slaPercentageToday = t.total > 0 ? Math.round((t.within_sla / t.total) * 100) : 100;

  const fleetStatus = { available: 0, en_route: 0, transporting: 0, maintenance: 0, offline: 0 };
  statusRows.forEach(r => { if (r.status in fleetStatus) fleetStatus[r.status] = r.c; });

  return {
    pendingRequests: pending.c,
    activeTrips: active.c,
    availableAmbulances: available.c,
    totalRequestsToday: t.total || 0,
    avgResponseTime: Math.round(t.avg_rt || 0),
    slaPercentageToday,
    fleetStatus,
    recentRequests: recentRows.map(r => ({
      id: r.id,
      status: r.status,
      emergencyType: r.emergency_type,
      createdAt: r.created_at,
    })),
  };
};

const getDriverEarnings = async (driverId, tenantId, startDate, endDate) => {
  let query = `
    SELECT
      da.driver_id,
      u.full_name as driver_name,
      COUNT(*) as total_trips,
      SUM(CASE WHEN da.status = 'completed' THEN 1 ELSE 0 END) as completed_trips,
      AVG(da.actual_duration_s) as avg_trip_duration_s
    FROM dispatch_assignments da
    JOIN users u ON da.driver_id = u.id
    WHERE 1=1
  `;
  const params = [];

  if (driverId) {
    query += ' AND da.driver_id = ?';
    params.push(driverId);
  }

  if (tenantId) {
    query += ' AND u.tenant_id = ?';
    params.push(tenantId);
  }

  if (startDate) {
    query += ' AND da.notified_at >= ?';
    params.push(startDate);
  }

  if (endDate) {
    // Make endDate INCLUSIVE of the whole day: a bare date '2026-06-27' is parsed as
    // midnight, so `notified_at <= '2026-06-27'` wrongly excluded every trip after
    // 00:00:00 that day (a single-day filter returned EMPTY). Use < next-day-midnight.
    query += ' AND da.notified_at < DATE_ADD(?, INTERVAL 1 DAY)';
    params.push(endDate);
  }

  query += ' GROUP BY da.driver_id, u.full_name ORDER BY completed_trips DESC';

  const rows = await db.query(query, params);

  return rows.map(row => ({
    ...row,
    estimated_earnings: row.completed_trips * 15000,
  }));
};

module.exports = {
  getDispatchMetrics,
  getDriverPerformance,
  getDriverEarnings,
  getSLAViolations,
  getFleetUtilization,
  exportReport,
  getDashboardMetrics,
};
