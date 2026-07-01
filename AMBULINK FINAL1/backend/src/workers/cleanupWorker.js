const { Worker } = require('bullmq');
const db = require('../config/database');
const redis = require('../config/redis');
const logger = require('../config/logger');
const config = require('../config/env');
const clientSessionService = require('../services/client/clientSessionService');

const cleanupWorker = new Worker(
  'cleanup_queue',
  async (job) => {
    logger.info('Starting cleanup job');

    try {
      const otpResult = await db.query(
        'DELETE FROM otp_codes WHERE expires_at < NOW()'
      );
      logger.info('Expired OTPs deleted', { count: otpResult.affectedRows });

      const tokenResult = await db.query(
        'DELETE FROM refresh_tokens WHERE expires_at < NOW() OR revoked = 1'
      );
      logger.info('Expired/revoked tokens deleted', { count: tokenResult.affectedRows });

      const ussdResult = await db.query(
        'DELETE FROM ussd_sessions WHERE expires_at < NOW()'
      );
      logger.info('Expired USSD sessions deleted', { count: ussdResult.affectedRows });

      const locationResult = await db.query(
        'DELETE FROM location_history WHERE recorded_at < DATE_SUB(NOW(), INTERVAL 90 DAY)'
      );
      logger.info('Old location history deleted', { count: locationResult.affectedRows });

      // Expire dormant client sessions (no GPS ping in > 10 minutes)
      const expiredSessions = await clientSessionService.expireDormantSessions();
      logger.info('Dormant client sessions expired', { count: expiredSessions });

      // Auto-close deployments with no GPS ping in > 2 hours (driver forgot to undeploy)
      const staleDeployments = await db.query(
        `UPDATE deployments SET status = 'inactive', undeployed_at = NOW()
         WHERE status = 'active' AND last_gps_at < DATE_SUB(NOW(), INTERVAL 2 HOUR)`
      );
      if (staleDeployments.affectedRows > 0) {
        // Set those ambulances offline
        await db.query(
          `UPDATE ambulances a
           JOIN deployments d ON d.ambulance_id = a.id
           SET a.status = 'offline', a.current_driver_id = NULL
           WHERE d.status = 'inactive' AND d.undeployed_at >= DATE_SUB(NOW(), INTERVAL 1 MINUTE)`
        );
        logger.info('Stale deployments auto-closed', { count: staleDeployments.affectedRows });
      }

      const keys = await redis.client.keys('ambulink:otp:*');
      if (keys.length > 0) {
        for (const key of keys) {
          const ttl = await redis.client.ttl(key);
          if (ttl === -1) {
            await redis.del(key);
          }
        }
        logger.info('Redis OTP keys cleaned', { count: keys.length });
      }

      return { 
        success: true, 
        otpsDeleted: otpResult.affectedRows,
        tokensDeleted: tokenResult.affectedRows,
        ussdDeleted: ussdResult.affectedRows,
        locationsDeleted: locationResult.affectedRows,
      };

    } catch (error) {
      logger.error('Cleanup job error', { error: error.message });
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

cleanupWorker.on('completed', (job, result) => {
  logger.info('Cleanup job completed', { result });
});

cleanupWorker.on('failed', (job, err) => {
  logger.error('Cleanup job failed', { error: err.message });
});

module.exports = cleanupWorker;
