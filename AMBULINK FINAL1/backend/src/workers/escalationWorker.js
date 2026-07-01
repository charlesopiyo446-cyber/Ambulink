const { Worker } = require('bullmq');
const db = require('../config/database');
const dispatchEngine = require('../services/dispatch/dispatchEngine');
const collisionGuard = require('../services/dispatch/collisionGuard');
const haversine = require('../services/dispatch/haversine');
const zeroUnitsFallback = require('../services/dispatch/zeroUnitsFallback');
const logger = require('../config/logger');
const config = require('../config/env');
const { DEPLOYMENT_GPS_STALE_THRESHOLD_S, REDIS_KEYS, ESCALATION_MAX_ATTEMPTS } = require('../config/constants');
const redis = require('../config/redis');

// Change Set A: the approval gate is active only for emergencies when flagged on.
const gateOn = (request) =>
  !!config.features.emergencyApprovalGate && request?.request_type === 'emergency';

const escalationWorker = new Worker(
  'escalation_queue',
  async (job) => {
    const { requestId, assignmentId, escalationLevel } = job.data;

    logger.info('Processing escalation', { requestId, assignmentId, escalationLevel });

    const [assignment] = await db.query(
      'SELECT * FROM dispatch_assignments WHERE id = ?',
      [assignmentId]
    );

    if (
      !assignment ||
      ['accepted', 'en_route', 'on_scene', 'transporting', 'completed', 'failed', 'escalated', 'superseded', 'cancelled'].includes(
        assignment.status
      )
    ) {
      logger.info('Assignment already handled, skipping escalation', { assignmentId });
      return { skipped: true };
    }

    const [request] = await db.query('SELECT * FROM dispatch_requests WHERE id = ?', [requestId]);

    if (
      !request ||
      ['accepted', 'in_progress', 'transporting', 'completed', 'cancelled', 'cancelled_admin', 'failed'].includes(
        request.status
      )
    ) {
      logger.info('Request already handled, skipping escalation', { requestId });
      return { skipped: true };
    }

    // Mark this assignment as escalated and release its ambulance lock.
    // CONDITIONAL on it still being 'notified' — this closes the accept-vs-escalate
    // race: if the driver accepted in the window between our read above and now,
    // the row is already 'accepted' and affectedRows is 0, so we must NOT escalate
    // (which would clobber the acceptance, release the lock, and double-notify the
    // next driver). Bail out and leave the acceptance intact.
    // A 'pending_approval' assignment that times out here means NO admin approved in
    // the 60 s window → exclude this ambulance and re-select (workflow Phase 3 / A8),
    // exactly like a driver no-response on a 'notified' assignment.
    const escResult = await db.query(
      'UPDATE dispatch_assignments SET status = "escalated", escalation_level = ? WHERE id = ? AND status IN ("notified","pending_approval")',
      [escalationLevel, assignmentId]
    );
    if (!escResult.affectedRows) {
      logger.info('Assignment accepted/approved/handled concurrently, skipping escalation', { assignmentId });
      return { skipped: true, reason: 'handled_concurrently' };
    }
    await collisionGuard.releaseAmbulanceLock(assignment.ambulance_id).catch(() => {});

    // Re-offer to the next-nearest eligible unit. The selection (tenant-first, bounded
    // by ESCALATION_MAX_ATTEMPTS, skipping tenants with no reachable admin, zero-units
    // fallback) lives in ONE shared place — dispatchEngine.escalateToNextNearest — used
    // by this 60 s timeout AND by an admin decline, so both behave identically.
    return await dispatchEngine.escalateToNextNearest(requestId, escalationLevel);
  },
  {
    connection: {
      host: config.redis.host,
      port: config.redis.port,
      password: config.redis.password,
    },
    concurrency: 5,
  }
);

escalationWorker.on('completed', (job) => {
  logger.info('Escalation job completed', { jobId: job.id });
});

escalationWorker.on('failed', (job, err) => {
  logger.error('Escalation job failed', { jobId: job?.id, error: err.message });
});

module.exports = escalationWorker;
