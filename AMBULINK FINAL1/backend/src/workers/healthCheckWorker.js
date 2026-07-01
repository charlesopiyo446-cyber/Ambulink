const { Worker } = require('bullmq');
const db = require('../config/database');
const redis = require('../config/redis');
const firebase = require('../config/firebase');
const axios = require('axios');
const logger = require('../config/logger');
const config = require('../config/env');
const fcmService = require('../services/notification/fcmService');

const healthCheckWorker = new Worker(
  'health_check_queue',
  async (job) => {
    logger.info('Starting health check');

    const health = {
      timestamp: new Date().toISOString(),
      services: {},
    };

    try {
      await db.query('SELECT 1');
      health.services.mysql = { status: 'ok', latency: 0 };
    } catch (err) {
      health.services.mysql = { status: 'error', message: err.message };
      logger.error('MySQL health check failed', { error: err.message });
    }

    try {
      const start = Date.now();
      await redis.client.ping();
      health.services.redis = { status: 'ok', latency: Date.now() - start };
    } catch (err) {
      health.services.redis = { status: 'error', message: err.message };
      logger.error('Redis health check failed', { error: err.message });
    }

    try {
      await firebase.database.ref('.info/connected').once('value');
      health.services.firebase = { status: 'ok' };
    } catch (err) {
      health.services.firebase = { status: 'error', message: err.message };
      logger.error('Firebase health check failed', { error: err.message });
    }

    try {
      // Probe the Distance Matrix API — the actual Maps service the dispatch
      // engine relies on (Geocoding is not enabled on the dispatch key).
      const mapsRes = await axios.get('https://maps.googleapis.com/maps/api/distancematrix/json', {
        params: {
          origins: '0.3476,32.5825',
          destinations: '0.3136,32.5811',
          mode: 'driving',
          key: config.googleMaps.apiKey,
        },
        timeout: 5000,
      });
      if (mapsRes.data && (mapsRes.data.status === 'OK' || mapsRes.data.status === 'ZERO_RESULTS')) {
        health.services.googleMaps = { status: 'ok' };
      } else {
        health.services.googleMaps = { status: 'error', message: `Distance Matrix status: ${mapsRes.data?.status}` };
        logger.error('Google Maps health check failed', { status: mapsRes.data?.status });
      }
    } catch (err) {
      health.services.googleMaps = { status: 'error', message: err.message };
      logger.error('Google Maps health check failed', { error: err.message });
    }

    const failedServices = Object.values(health.services).filter(s => s.status === 'error');
    if (failedServices.length > 0) {
      logger.warn('Health check detected failures', { failedCount: failedServices.length });
    }

    // Fleet health alerts: notify fleet managers about flags (throttle to once per hour per tenant)
    try {
      const tenants = await db.query('SELECT id FROM tenants WHERE is_active = 1');
      for (const tenant of tenants) {
        const cacheKey = `ambulink:fleet_health_alerted:${tenant.id}`;
        const alreadyAlerted = await redis.client.get(cacheKey);
        if (alreadyAlerted) continue;

        const FUEL_MIN = 20, MAINT_DAYS = 7, INS_DAYS = 30;
        const [lowFuel] = await db.query(
          'SELECT COUNT(*) as c FROM ambulances WHERE tenant_id = ? AND is_active = 1 AND fuel_level IS NOT NULL AND fuel_level < ?',
          [tenant.id, FUEL_MIN]
        );
        const [maintDue] = await db.query(
          'SELECT COUNT(*) as c FROM ambulances WHERE tenant_id = ? AND is_active = 1 AND maintenance_due_date IS NOT NULL AND maintenance_due_date <= DATE_ADD(CURDATE(), INTERVAL ? DAY)',
          [tenant.id, MAINT_DAYS]
        );
        const [insExp] = await db.query(
          'SELECT COUNT(*) as c FROM ambulances WHERE tenant_id = ? AND is_active = 1 AND insurance_expiry IS NOT NULL AND insurance_expiry <= DATE_ADD(CURDATE(), INTERVAL ? DAY)',
          [tenant.id, INS_DAYS]
        );

        const flags = [];
        if (lowFuel.c > 0) flags.push(`${lowFuel.c} ambulance(s) low on fuel (<${FUEL_MIN}%)`);
        if (maintDue.c > 0) flags.push(`${maintDue.c} ambulance(s) due for maintenance`);
        if (insExp.c > 0) flags.push(`${insExp.c} ambulance(s) with insurance expiring soon`);

        if (flags.length === 0) continue;

        const fleetManagers = await db.query(
          'SELECT id FROM users WHERE tenant_id = ? AND role = ? AND is_active = 1',
          [tenant.id, 'fleet_manager']
        );

        for (const fm of fleetManagers) {
          await fcmService.sendPushNotification(fm.id, {
            notification: {
              title: 'Fleet Health Alert',
              body: flags.join('; '),
            },
            data: { action: 'fleet_health_alert', tenantId: tenant.id.toString() },
          }).catch(() => {});
        }

        // Don't re-alert for 1 hour
        await redis.client.set(cacheKey, '1', 'EX', 3600);
        logger.info('Fleet health alerts sent', { tenantId: tenant.id, flags });
      }
    } catch (fleetErr) {
      logger.warn('Fleet health alert check failed', { error: fleetErr.message });
    }

    return health;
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

healthCheckWorker.on('completed', (job, result) => {
  logger.info('Health check completed', { result });
});

healthCheckWorker.on('failed', (job, err) => {
  logger.error('Health check failed', { error: err.message });
});

module.exports = healthCheckWorker;
