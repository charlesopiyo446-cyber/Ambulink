const { Worker, Queue } = require('bullmq');
const db = require('../config/database');
const fcmService = require('../services/notification/fcmService');
const logger = require('../config/logger');
const config = require('../config/env');

const redisConnection = {
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password,
};

const bookingReminderQueue = new Queue('booking_reminder_queue', { connection: redisConnection });

const bookingReminderWorker = new Worker(
  'booking_reminder_queue',
  async (job) => {
    const { requestId } = job.data;

    const [request] = await db.query(
      `SELECT dr.id, dr.client_id, dr.status, dr.pickup_at,
              u.full_name as client_name
       FROM dispatch_requests dr
       JOIN users u ON dr.client_id = u.id
       WHERE dr.id = ?`,
      [requestId]
    );

    if (!request) {
      logger.warn('Booking reminder: request not found', { requestId });
      return { skipped: true };
    }

    if (!['pending', 'accepted'].includes(request.status)) {
      logger.info('Booking reminder: request already handled or cancelled', { requestId, status: request.status });
      return { skipped: true, status: request.status };
    }

    const pickupTime = new Date(request.pickup_at).toLocaleTimeString('en-UG', { hour: '2-digit', minute: '2-digit' });

    await fcmService.sendPushNotification(request.client_id, {
      notification: {
        title: 'Trip Reminder — 1 Hour',
        body: `Your scheduled ambulance pickup is at ${pickupTime}. Please be ready.`,
      },
      data: {
        requestId: requestId.toString(),
        action: 'booking_reminder',
      },
    }).catch(err => logger.warn('Booking reminder FCM failed', { requestId, err: err.message }));

    // Also notify the assigned driver if any
    const [assignment] = await db.query(
      `SELECT da.driver_id, u.full_name as driver_name
       FROM dispatch_assignments da
       JOIN users u ON da.driver_id = u.id
       WHERE da.request_id = ? AND da.status IN ('accepted', 'en_route')
       LIMIT 1`,
      [requestId]
    );

    if (assignment) {
      await fcmService.sendPushNotification(assignment.driver_id, {
        notification: {
          title: 'Scheduled Trip Reminder',
          body: `Your scheduled booking (Request #${requestId}) starts in 1 hour. Please prepare.`,
        },
        data: {
          requestId: requestId.toString(),
          action: 'booking_reminder_driver',
        },
      }).catch(err => logger.warn('Driver booking reminder FCM failed', { requestId, err: err.message }));
    }

    logger.info('Booking reminder sent', { requestId });
    return { sent: true };
  },
  { connection: redisConnection, concurrency: 10 }
);

bookingReminderWorker.on('failed', (job, err) => {
  logger.error('Booking reminder job failed', { jobId: job?.id, error: err.message });
});

module.exports = { bookingReminderWorker, bookingReminderQueue };
