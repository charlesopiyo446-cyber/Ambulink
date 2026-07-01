const redis = require('../../config/redis');
const { REDIS_KEYS, AMBULANCE_LOCK_TTL_S } = require('../../config/constants');

const REQUEST_LOCK_TTL_S = 3600;

// ── Per-request lock (tracks primary ambulance for backward compat) ───────────

const setLock = async (requestId, ambulanceId) => {
  const key = `${REDIS_KEYS.DISPATCH_LOCK}${requestId}`;
  const result = await redis.client.set(key, ambulanceId.toString(), 'NX', 'EX', REQUEST_LOCK_TTL_S);
  return result === 'OK';
};

const releaseLock = async (requestId) => {
  await redis.del(`${REDIS_KEYS.DISPATCH_LOCK}${requestId}`);
};

const getLock = async (requestId) => {
  return await redis.get(`${REDIS_KEYS.DISPATCH_LOCK}${requestId}`);
};

// ── Per-ambulance cross-request lock ─────────────────────────────────────────
// Prevents the same ambulance being dispatched to two requests simultaneously.
// Uses NX (set if not exists) so only one request wins the race.

const lockAmbulance = async (ambulanceId, requestId) => {
  const key = `${REDIS_KEYS.AMBULANCE_LOCK}${ambulanceId}`;
  const result = await redis.client.set(
    key,
    requestId.toString(),
    'NX',
    'EX',
    AMBULANCE_LOCK_TTL_S
  );
  return result === 'OK'; // false = already dispatched to another request
};

const releaseAmbulanceLock = async (ambulanceId) => {
  await redis.del(`${REDIS_KEYS.AMBULANCE_LOCK}${ambulanceId}`);
};

const isAmbulanceLocked = async (ambulanceId) => {
  const val = await redis.get(`${REDIS_KEYS.AMBULANCE_LOCK}${ambulanceId}`);
  return val !== null;
};

// Release all ambulance locks for a request (used on cancel/complete)
const releaseAllAmbulanceLocks = async (ambulanceIds) => {
  for (const id of ambulanceIds) {
    await releaseAmbulanceLock(id).catch(() => {});
  }
};

module.exports = {
  // Per-request (backward compat)
  setLock,
  releaseLock,
  getLock,
  // Per-ambulance (collision prevention)
  lockAmbulance,
  releaseAmbulanceLock,
  isAmbulanceLocked,
  releaseAllAmbulanceLocks,
};
