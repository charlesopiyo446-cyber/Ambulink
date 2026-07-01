const { Worker } = require('bullmq');
const db = require('../config/database');
const dispatchEngine = require('../services/dispatch/dispatchEngine');
const smsService = require('../services/notification/smsService');
const fcmService = require('../services/notification/fcmService');
const auditService = require('../services/audit/auditService');
const logger = require('../config/logger');
const config = require('../config/env');

const retryWorker = new Worker(
  'retry_queue',
  async (job) => {
    const { requestId, retryCount } = job.data;

    logger.info('Processing retry', { requestId, retryCount });

    const [request] = await db.query('SELECT * FROM dispatch_requests WHERE id = ?', [requestId]);

    if (!request || ['accepted', 'in_progress', 'transporting', 'completed', 'cancelled', 'cancelled_admin', 'failed'].includes(request.status)) {
      logger.info('Request already handled, skipping retry', { requestId });
      return { skipped: true };
    }

    try {
      const result = await dispatchEngine.dispatch(requestId, retryCount);

      if (result.success && result.assignmentsCreated > 0) {
        logger.info('Retry successful, ambulances dispatched', { requestId, assignmentsCreated: result.assignmentsCreated });
        return { success: true, assignmentsCreated: result.assignmentsCreated };
      }

      if (retryCount >= 15) {
        logger.error('Max retries reached, marking request as failed', { requestId });

        await db.query(
          'UPDATE dispatch_requests SET status = "failed", updated_at = NOW() WHERE id = ?',
          [requestId]
        );

        const [reqRow] = await db.query(
          `SELECT r.*, u.phone, u.full_name, u.id AS client_user_id, u.tenant_id AS client_tenant
           FROM dispatch_requests r
           JOIN users u ON r.client_id = u.id
           WHERE r.id = ?`,
          [requestId]
        );

        if (reqRow) {
          const createdAt = new Date(reqRow.created_at).getTime();
          const responseTimeS = Math.floor((Date.now() - createdAt) / 1000);

          // Create SLA violation record
          await db.query(
            `INSERT INTO sla_violations (request_id, tenant_id, violation_type, response_time_s, severity)
             VALUES (?, ?, 'NO_AMBULANCE_DISPATCHED', ?, 'high')`,
            [requestId, reqRow.client_tenant, responseTimeS]
          ).catch(() => {});

          await auditService.log({
            actorId: null, actorRole: 'system',
            action: 'SLA_VIOLATION',
            entityType: 'request', entityId: requestId,
            metadata: { response_time_s: responseTimeS, reason: 'no_ambulance_dispatched' },
            ipAddress: null,
          }).catch(() => {});

          // Notify all hospital admins for this tenant
          const admins = await db.query(
            `SELECT id FROM users WHERE tenant_id = ? AND role IN ('hospital_admin','hospital_sysadmin') AND is_active = 1`,
            [reqRow.client_tenant]
          );
          if (admins.length) {
            await fcmService.sendMulticast(admins.map(a => a.id), {
              notification: {
                title: 'SLA Violation — No Ambulance Dispatched',
                body: `Request #${requestId} could not be assigned an ambulance after ${Math.round(responseTimeS / 60)} minutes.`,
              },
              data: { type: 'sla_violation', requestId: String(requestId) },
            }).catch(() => {});
          }

          // Notify client: call emergency services
          await smsService.sendSMS(
            reqRow.phone,
            `AMBULINK: No ambulance could be dispatched for request #${requestId}. Please call emergency services directly: 0800-123-456`
          ).catch(() => {});

          await fcmService.sendPushNotification(reqRow.client_user_id, {
            notification: {
              title: 'No Ambulance Available',
              body: 'No ambulance could be dispatched. Please call emergency services directly.',
            },
            data: { type: 'dispatch_failed', requestId: String(requestId) },
          }).catch(() => {});
        }

        return { failed: true, maxRetriesReached: true };
      }

      logger.info('Retry unsuccessful, will retry again', { requestId, retryCount });
      return { success: false, willRetry: true };

    } catch (error) {
      logger.error('Retry error', { requestId, retryCount, error: error.message });
      throw error;
    }
  },
  {
    connection: {
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
    },
    concurrency: 3,
  }
);

retryWorker.on('completed', (job) => {
  logger.info('Retry job completed', { jobId: job.id });
});

retryWorker.on('failed', (job, err) => {
  logger.error('Retry job failed', { jobId: job?.id, error: err.message });
});

module.exports = retryWorker;
