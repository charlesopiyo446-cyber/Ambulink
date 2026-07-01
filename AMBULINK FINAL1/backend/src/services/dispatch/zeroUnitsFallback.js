const { Queue } = require('bullmq');
const db = require('../../config/database');
const redis = require('../../config/redis');
const fcmService = require('../notification/fcmService');
const smsService = require('../notification/smsService');
const auditService = require('../audit/auditService');
const logger = require('../../config/logger');

const retryQueue = new Queue('retry_queue', { connection: redis.client });

// Maximum number of 60s retry cycles before a request is abandoned (handled by
// retryWorker, which marks it failed + raises an SLA violation). Keep in sync
// with the `retryCount >= MAX_RETRIES` check in workers/retryWorker.js.
const MAX_RETRIES = 15;

/**
 * No-units fallback. Bounded and idempotent per retry cycle:
 *   • retryCount === 0  → first occurrence: notify the client once + audit.
 *   • retryCount > 0    → a scheduled retry still found no units: NO re-notify
 *                         (prevents the SMS/FCM storm that previously fired on
 *                         every 60s cycle for every stuck request).
 *   • Schedules the NEXT retry only while under MAX_RETRIES, incrementing the
 *     counter so the loop terminates instead of running forever. At the cap we
 *     stop scheduling and let retryWorker mark the request failed.
 */
const handle = async (requestId, retryCount = 0) => {
  try {
    // Only touch status + notify the client on the FIRST no-units detection.
    if (retryCount === 0) {
      await db.query(
        "UPDATE dispatch_requests SET status = 'pending_no_units' WHERE id = ?",
        [requestId]
      );

      const [request] = await db.query(
        'SELECT dr.*, u.phone, u.full_name FROM dispatch_requests dr JOIN users u ON dr.client_id = u.id WHERE dr.id = ?',
        [requestId]
      );

      if (!request) {
        throw new Error('Request not found');
      }

      // Fire-and-forget: FCM and SMS are notifications only — don't block fallback logic
      fcmService.sendPushNotification(request.client_id, {
        notification: {
          title: 'No Ambulances Available',
          body: 'We are arranging help. Please call emergency hotline: 0800-123-456',
        },
        data: {
          requestId: requestId.toString(),
          action: 'no_units_available',
        },
      }).catch(err => logger.warn('Zero-units FCM failed', { requestId, err: err.message }));

      smsService.sendSMS(
        request.phone,
        `AMBULINK: No ambulances currently available. Emergency hotline: 0800-123-456. Request ID: ${requestId}`
      ).catch(err => logger.warn('Zero-units SMS failed', { requestId, err: err.message }));

      await auditService.log({
        actorId: null,
        actorRole: 'system',
        action: 'NO_UNITS_AVAILABLE',
        entityType: 'request',
        entityId: requestId,
        metadata: { clientId: request.client_id },
        ipAddress: null,
      });
    }

    // Schedule the next retry only while under the cap. Passing an INCREMENTED
    // retryCount is what lets the loop terminate (retryWorker fails the request
    // once retryCount reaches MAX_RETRIES). Without this the counter stayed 0
    // forever and every request re-notified + re-queued indefinitely.
    if (retryCount < MAX_RETRIES) {
      await retryQueue.add(
        'retry-dispatch',
        { requestId, retryCount: retryCount + 1 },
        { delay: 60000, removeOnComplete: true, removeOnFail: true }
      );
      logger.warn('Zero units fallback — retry scheduled', { requestId, retryCount: retryCount + 1 });
    } else {
      logger.warn('Zero units fallback — retry cap reached, no further retries', { requestId, retryCount });
    }
  } catch (error) {
    logger.error('Zero units fallback error:', error.message);
    throw error;
  }
};

module.exports = {
  handle,
};
