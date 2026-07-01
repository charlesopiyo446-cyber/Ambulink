const { Queue } = require('bullmq');
const redis = require('../../config/redis');
const { ESCALATION_DELAY_MS } = require('../../config/constants');
const logger = require('../../config/logger');

const escalationQueue = new Queue('escalation_queue', {
  connection: redis.client,
});

const scheduleEscalation = async (requestId, assignmentId, escalationLevel = 1, nextCandidateRank = null, delayMs = ESCALATION_DELAY_MS, phase = 'driver_ack') => {
  try {
    const job = await escalationQueue.add(
      'escalate-request',
      {
        requestId,
        assignmentId,
        escalationLevel,
        nextCandidateRank,
        // 'admin_ack' = waiting for tenant-admin APPROVE; 'driver_ack' = waiting for
        // driver CONFIRM. The worker treats both as a timeout → exclude + re-select.
        phase,
      },
      {
        // Per spec Section 4.2.1: emergencies use a shorter (60 s) per-driver
        // window; non-emergency flows fall back to the 3-min default.
        delay: delayMs,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: true,
      }
    );

    logger.info('Escalation scheduled', { requestId, assignmentId, jobId: job.id });
    return job.id;
  } catch (error) {
    logger.error('Failed to schedule escalation:', error.message);
    throw error;
  }
};

const cancelEscalation = async (jobId) => {
  try {
    if (!jobId) return;
    
    const job = await escalationQueue.getJob(jobId);
    if (job) {
      await job.remove();
      logger.info('Escalation cancelled', { jobId });
    }
  } catch (error) {
    logger.error('Failed to cancel escalation:', error.message);
  }
};

module.exports = {
  escalationQueue,
  scheduleEscalation,
  cancelEscalation,
};
