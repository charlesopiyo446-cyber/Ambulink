const app = require('./app');
const config = require('./config/env');
const logger = require('./config/logger');
const db = require('./config/database');
const redis = require('./config/redis');
const firebase = require('./config/firebase');
const wsServer = require('./websocket/wsServer');
const { startUsbBridge, stopUsbBridge } = require('./utils/usbBridge');
const { Queue } = require('bullmq');

const PORT = config.port;

const startServer = async () => {
  try {
    // Test database connection
    const dbHealth = await db.healthCheck();
    if (dbHealth.status !== 'healthy') {
      throw new Error('Database connection failed');
    }
    logger.info('✅ Database connected');

    // Test Redis connection
    const redisHealth = await redis.healthCheck();
    if (redisHealth.status !== 'healthy') {
      throw new Error('Redis connection failed');
    }
    logger.info('✅ Redis connected');

    // Test Firebase connection
    const firebaseHealth = await firebase.healthCheck();
    if (firebaseHealth.status !== 'healthy') {
      logger.warn('⚠️  Firebase connection issue');
    } else {
      logger.info('✅ Firebase connected');
    }

    // Start BullMQ workers
    require('./workers/escalationWorker');
    require('./workers/retryWorker');
    require('./workers/cleanupWorker');
    require('./workers/healthCheckWorker');
    require('./workers/reportWorker');
    require('./workers/bookingReminderWorker');
    require('./workers/reconcilerWorker');
    const { delayMonitorQueue } = require('./workers/delayMonitorWorker');
    logger.info('✅ BullMQ workers started');

    // Schedule recurring jobs (idempotent via jobId)
    const redisConnection = { host: config.redis.host, port: config.redis.port, password: config.redis.password };
    const cleanupQueue = new Queue('cleanup_queue', { connection: redisConnection });
    const healthCheckQueue = new Queue('health_check_queue', { connection: redisConnection });
    const reportQueue = new Queue('report_queue', { connection: redisConnection });

    // Clear any leftover repeat jobs from previous runs to prevent accumulation.
    // Without this, each server restart adds NEW repeat job instances to Redis.
    const purgeRepeatJobs = async (queue) => {
      try {
        const repeatable = await queue.getRepeatableJobs();
        for (const job of repeatable) {
          await queue.removeRepeatableByKey(job.key);
        }
      } catch (_) { /* non-fatal */ }
    };
    await Promise.all([
      purgeRepeatJobs(cleanupQueue),
      purgeRepeatJobs(healthCheckQueue),
      purgeRepeatJobs(reportQueue),
      purgeRepeatJobs(delayMonitorQueue),
    ]);

    await cleanupQueue.add('cleanup', {}, { repeat: { pattern: '0 2 * * *' }, removeOnComplete: { count: 1 } });
    await healthCheckQueue.add('health-check', {}, { repeat: { every: 60000 }, removeOnComplete: { count: 1 } });
    await reportQueue.add('daily-report', {}, { repeat: { pattern: '0 6 * * *' }, removeOnComplete: { count: 1 } });
    await delayMonitorQueue.add('delay-check', {}, { repeat: { every: 2 * 60 * 1000 }, removeOnComplete: { count: 1 } });
    logger.info('✅ Recurring jobs scheduled');

    // Start HTTP server — bind on all interfaces so LAN/USB connections reach it
    const server = app.listen(PORT, '0.0.0.0', () => {
      logger.info(`🚀 AMBULINK API Server running on port ${PORT}`);
      logger.info(`📍 Environment: ${config.env}`);
      logger.info(`🔗 Local:   http://localhost:${PORT}/api/v1`);
      logger.info(`🔗 Network: http://<your-LAN-IP>:${PORT}/api/v1`);
    });

    // Attach WebSocket server to the same HTTP server (same port)
    wsServer.attach(server);
    logger.info(`🔌 WebSocket server ready on ws://localhost:${PORT}`);

    // USB bridge — detect cabled phones and auto-maintain `adb reverse tcp:PORT`
    // so the mobile app reaches this backend over USB on localhost. Runs on every
    // restart and self-heals if the tunnel drops; no-ops to WiFi when no cable.
    startUsbBridge(PORT);

    // Graceful shutdown
    const gracefulShutdown = async (signal) => {
      logger.info(`${signal} received, shutting down gracefully...`);

      stopUsbBridge();

      server.close(async () => {
        logger.info('HTTP server closed');
        
        try {
          await db.primaryPool.end();
          await db.replicaPool.end();
          logger.info('Database connections closed');
          
          redis.client.disconnect();
          logger.info('Redis connection closed');
          
          process.exit(0);
        } catch (error) {
          logger.error('Error during shutdown:', error.message);
          process.exit(1);
        }
      });

      // Force shutdown after 10 seconds
      setTimeout(() => {
        logger.error('Forced shutdown after timeout');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
    process.on('SIGINT', () => gracefulShutdown('SIGINT'));

    // Unhandled rejection handler
    process.on('unhandledRejection', (reason, promise) => {
      logger.error('Unhandled Rejection:', { reason, promise });
    });

    // Uncaught exception handler
    process.on('uncaughtException', (error) => {
      logger.error('Uncaught Exception:', error);
      process.exit(1);
    });

  } catch (error) {
    logger.error('Failed to start server:', error.message);
    process.exit(1);
  }
};

startServer();
