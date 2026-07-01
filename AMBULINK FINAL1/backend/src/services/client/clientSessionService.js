const db = require('../../config/database');
const redis = require('../../config/redis');
const logger = require('../../config/logger');
const { REDIS_KEYS, REDIS_TTL, CLIENT_DORMANCY_S } = require('../../config/constants');
const { ValidationError } = require('../../utils/errorClasses');

/**
 * Start or resume a client GPS session.
 * Called when client logs in or opens the app.
 */
const startSession = async ({ clientId, deviceId, deviceModel }) => {
  // The mobile app may not send a hardware device id (it sends only the platform
  // name). client_sessions.device_id is NOT NULL, so fall back to a stable,
  // per-client value to avoid a 500 that would silently stop client GPS tracking.
  const did = deviceId || deviceModel || 'mobile';

  // Close any previous active session for this client on a different device
  await db.query(
    'UPDATE client_sessions SET is_active = 0, session_ended_at = NOW() WHERE client_id = ? AND is_active = 1 AND device_id != ?',
    [clientId, did]
  );

  // Check if session for this device already exists and is active
  const [existing] = await db.query(
    'SELECT id FROM client_sessions WHERE client_id = ? AND device_id = ? AND is_active = 1',
    [clientId, did]
  );

  if (existing) {
    await db.query(
      'UPDATE client_sessions SET last_seen_at = NOW() WHERE id = ?',
      [existing.id]
    );
    return existing.id;
  }

  const result = await db.query(
    'INSERT INTO client_sessions (client_id, device_id, device_model, last_seen_at) VALUES (?, ?, ?, NOW())',
    [clientId, did, deviceModel || null]
  );
  return result.insertId;
};

/**
 * End a client GPS session (logout or explicit end).
 */
const endSession = async (clientId) => {
  await db.query(
    'UPDATE client_sessions SET is_active = 0, session_ended_at = NOW() WHERE client_id = ? AND is_active = 1',
    [clientId]
  );
  await redis.del(`${REDIS_KEYS.CLIENT_GPS}${clientId}`);
  logger.info('Client session ended', { clientId });
};

/**
 * Update client GPS location.
 * Called by mobile app every 60 s (idle) or 30 s (active request).
 */
const updateClientLocation = async ({ clientId, lat, lng, accuracy_m, deviceId }) => {
  const now = Math.floor(Date.now() / 1000);

  // lat/lng are mandatory; accuracy_m is OPTIONAL (spec §5.11 — coarse/indoor
  // fixes accepted). Validate coordinates and default accuracy so a missing
  // field cannot crash the handler (was: undefined.toString() → 500).
  const latNum = Number(lat);
  const lngNum = Number(lng);
  if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90 ||
      !Number.isFinite(lngNum) || lngNum < -180 || lngNum > 180) {
    throw new ValidationError('Valid lat (-90..90) and lng (-180..180) are required');
  }
  const accNum = (accuracy_m == null || accuracy_m === '') ? null : Number(accuracy_m);

  // Store in Redis — the dispatch engine and request service read from here
  const key = `${REDIS_KEYS.CLIENT_GPS}${clientId}`;
  await redis.hmset(key, {
    lat: String(latNum),
    lng: String(lngNum),
    accuracy_m: accNum != null ? String(accNum) : '',
    ts: now.toString(),
  });
  await redis.expire(key, REDIS_TTL.CLIENT_GPS);

  // Update DB session's last position and last_seen_at
  await db.query(
    `UPDATE client_sessions
     SET last_lat = ?, last_lng = ?, last_accuracy_m = ?, last_seen_at = NOW(), gps_updates_count = gps_updates_count + 1
     WHERE client_id = ? AND is_active = 1`,
    [latNum, lngNum, accNum, clientId]
  );

  return { success: true };
};

/**
 * Get last known GPS position for a client.
 * Used by dispatch and request creation to auto-fill scene location.
 */
const getClientLocation = async (clientId) => {
  const key = `${REDIS_KEYS.CLIENT_GPS}${clientId}`;
  const data = await redis.hgetall(key);

  if (!data || !data.lat) return null;

  const age = Math.floor(Date.now() / 1000) - parseInt(data.ts || 0);
  if (age > CLIENT_DORMANCY_S) return null; // Too stale — treat as dormant

  return {
    lat: parseFloat(data.lat),
    lng: parseFloat(data.lng),
    accuracy_m: parseFloat(data.accuracy_m),
    ts: parseInt(data.ts),
    age_s: age,
  };
};

/**
 * Expire dormant client sessions (called by cleanup worker).
 * Marks sessions as inactive if last_seen_at is older than CLIENT_DORMANCY_S.
 */
const expireDormantSessions = async () => {
  const result = await db.query(
    `UPDATE client_sessions
     SET is_active = 0, session_ended_at = NOW()
     WHERE is_active = 1 AND last_seen_at < DATE_SUB(NOW(), INTERVAL ? SECOND)`,
    [CLIENT_DORMANCY_S]
  );
  return result.affectedRows;
};

module.exports = {
  startSession,
  endSession,
  updateClientLocation,
  getClientLocation,
  expireDormantSessions,
};
