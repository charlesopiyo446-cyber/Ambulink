const { Worker } = require('bullmq');
const db = require('../config/database');
const reportService = require('../services/reporting/reportService');
const logger = require('../config/logger');
const config = require('../config/env');

const reportWorker = new Worker(
  'report_queue',
  async (job) => {
    logger.info('Starting report generation job');

    try {
      await db.query(`
        INSERT INTO driver_stats_cache (driver_id, total_assignments, trips_completed, trips_declined, acceptance_rate_pct, avg_acceptance_time_s, avg_trip_duration_s)
        SELECT
          u.id,
          COUNT(da.id),
          SUM(CASE WHEN da.status = 'completed' THEN 1 ELSE 0 END),
          SUM(CASE WHEN da.status = 'declined' THEN 1 ELSE 0 END),
          ROUND(SUM(CASE WHEN da.status = 'completed' THEN 1 ELSE 0 END) * 100.0 / NULLIF(COUNT(da.id), 0), 2),
          ROUND(AVG(CASE WHEN da.accepted_at IS NOT NULL THEN TIMESTAMPDIFF(SECOND, da.notified_at, da.accepted_at) END), 0),
          ROUND(AVG(da.actual_duration_s), 0)
        FROM users u
        LEFT JOIN dispatch_assignments da ON da.driver_id = u.id
        WHERE u.role = 'driver'
        GROUP BY u.id
        ON DUPLICATE KEY UPDATE
          total_assignments = VALUES(total_assignments),
          trips_completed = VALUES(trips_completed),
          trips_declined = VALUES(trips_declined),
          acceptance_rate_pct = VALUES(acceptance_rate_pct),
          avg_acceptance_time_s = VALUES(avg_acceptance_time_s),
          avg_trip_duration_s = VALUES(avg_trip_duration_s),
          last_updated = NOW()
      `);

      logger.info('Driver stats cache refreshed');

      const tenants = await db.query('SELECT id, name FROM tenants WHERE is_active = 1');

      for (const tenant of tenants) {
        const metrics = await reportService.getDispatchMetrics(tenant.id, null, null);
        logger.info('Generated report for tenant', { tenantId: tenant.id, metrics });
      }

      return { success: true, tenantsProcessed: tenants.length };

    } catch (error) {
      logger.error('Report generation error', { error: error.message });
      throw error;
    }
  },
  {
    connection: {
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
    },
    concurrency: 1,
  }
);

reportWorker.on('completed', (job, result) => {
  logger.info('Report job completed', { result });
});

reportWorker.on('failed', (job, err) => {
  logger.error('Report job failed', { error: err.message });
});

module.exports = reportWorker;
