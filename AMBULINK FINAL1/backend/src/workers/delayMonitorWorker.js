/**
 * Delay Detection Worker — Section 11.3 of system spec.
 * Runs every 2 minutes. Alerts dispatcher if:
 *   - Ambulance hasn't moved 5 min after dispatch confirmation
 *   - Actual arrival time has exceeded ETA by more than 10 minutes
 */
const { Worker, Queue } = require('bullmq');
const db = require('../config/database');
const redis = require('../config/redis');
const fcmService = require('../services/notification/fcmService');
const logger = require('../config/logger');
const config = require('../config/env');
const { REDIS_KEYS } = require('../config/constants');

const redisConnection = {
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
};

const delayMonitorQueue = new Queue('delay_monitor_queue', { connection: redisConnection });

const haversine = (lat1, lng1, lat2, lng2) => {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
};

const STALE_THRESHOLD_S = 5 * 60; // 5 minutes no movement = delay alert
const ETA_OVERRUN_S = 10 * 60;    // 10 minutes past ETA = alert

const delayMonitorWorker = new Worker(
  'delay_monitor_queue',
  async () => {
    const now = Math.floor(Date.now() / 1000);

    // Find active in-progress requests with accepted assignments
    const activeAssignments = await db.query(
      `SELECT da.id as assignment_id, da.ambulance_id, da.driver_id, da.tenant_id,
              da.accepted_at, da.road_duration_s, da.haversine_dist_km,
              dr.id as request_id, dr.scene_lat, dr.scene_lng, dr.status
       FROM dispatch_assignments da
       JOIN dispatch_requests dr ON da.request_id = dr.id
       WHERE da.status IN ('accepted', 'en_route', 'on_scene')
         AND dr.status IN ('accepted', 'in_progress')
         AND da.accepted_at IS NOT NULL`,
      []
    );

    const alertedKey = 'ambulink:delay_alerted';

    for (const assignment of activeAssignments) {
      const alreadyAlerted = await redis.client.hexists(alertedKey, `${assignment.assignment_id}`);
      if (alreadyAlerted) continue;

      const gpsKey = `${REDIS_KEYS.AMBULANCE_GPS}${assignment.ambulance_id}`;
      const gps = await redis.hgetall(gpsKey);
      if (!gps || !gps.lat || !gps.ts) continue;

      const gpsAgeSec = now - parseInt(gps.ts || 0);
      const acceptedAgoSec = now - Math.floor(new Date(assignment.accepted_at).getTime() / 1000);

      let alertReason = null;

      // Alert: ambulance GPS stale > 5 minutes after acceptance (not moving)
      if (acceptedAgoSec > STALE_THRESHOLD_S && gpsAgeSec > STALE_THRESHOLD_S) {
        alertReason = `Ambulance not sending GPS updates for ${Math.round(gpsAgeSec / 60)} minutes after dispatch acceptance.`;
      }

      // Alert: ETA overrun > 10 minutes
      if (!alertReason && assignment.road_duration_s && acceptedAgoSec > (assignment.road_duration_s + ETA_OVERRUN_S)) {
        const overrunMin = Math.round((acceptedAgoSec - assignment.road_duration_s) / 60);
        alertReason = `Ambulance is ${overrunMin} minutes past estimated arrival time.`;
      }

      if (!alertReason) continue;

      // Find tenant admins/dispatchers to notify
      const dispatchers = await db.query(
        `SELECT id FROM users WHERE tenant_id = ? AND role IN ('hospital_admin', 'hospital_sysadmin') AND is_active = 1`,
        [assignment.tenant_id]
      );

      for (const dispatcher of dispatchers) {
        await fcmService.sendPushNotification(dispatcher.id, {
          notification: {
            title: 'Dispatch Delay Alert',
            body: `Request #${assignment.request_id}: ${alertReason}`,
          },
          data: {
            requestId: assignment.request_id.toString(),
            action: 'delay_alert',
            ambulanceId: assignment.ambulance_id.toString(),
          },
        }).catch(err => logger.warn('Delay alert FCM failed', { dispatcher: dispatcher.id, err: err.message }));
      }

      // Mark this assignment as alerted so we don't spam (expires in 30 min)
      await redis.client.hset(alertedKey, `${assignment.assignment_id}`, '1');
      await redis.client.expire(alertedKey, 1800);

      logger.warn('Delay alert sent', { requestId: assignment.request_id, ambulanceId: assignment.ambulance_id, alertReason });
    }

    return { checked: activeAssignments.length };
  },
  { connection: redisConnection, concurrency: 1 }
);

delayMonitorWorker.on('failed', (job, err) => {
  logger.error('Delay monitor job failed', { jobId: job?.id, error: err.message });
});

module.exports = { delayMonitorWorker, delayMonitorQueue };
