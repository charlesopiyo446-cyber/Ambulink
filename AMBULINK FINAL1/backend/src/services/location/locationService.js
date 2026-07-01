const redis = require('../../config/redis');
const firebase = require('../../config/firebase');
const db = require('../../config/database');
const gpsValidator = require('./gpsValidator');
const deploymentService = require('../deployment/deploymentService');
const logger = require('../../config/logger');
const { REDIS_KEYS, REDIS_TTL, FLEET_FALLBACK_MAX_AGE_S } = require('../../config/constants');

const VALID_DRIVER_STATES = new Set(['available', 'en_route', 'on_scene', 'transporting', 'completed']);

const updateLocation = async ({ ambulanceId, driverId, lat, lng, accuracy_m, speed_kmh, heading, ts, driver_state }) => {
  try {
    if (!gpsValidator.validateAccuracy(accuracy_m)) {
      logger.warn('GPS accuracy too low', { ambulanceId, accuracy_m });
      return { success: false, reason: 'accuracy_too_low' };
    }

    if (!gpsValidator.validateSpeed(speed_kmh)) {
      logger.warn('GPS speed invalid', { ambulanceId, speed_kmh });
      return { success: false, reason: 'speed_invalid' };
    }

    if (!gpsValidator.validateCoordinates(lat, lng)) {
      logger.warn('GPS coordinates invalid', { ambulanceId, lat, lng });
      return { success: false, reason: 'coordinates_invalid' };
    }

    // Per spec Section 5.4: driver_state is mandatory for dispatch staleness enforcement.
    // Normalise incoming state; fall back to 'available' for backwards-compatible callers.
    const normalizedState = VALID_DRIVER_STATES.has(driver_state) ? driver_state : 'available';

    const key = `${REDIS_KEYS.AMBULANCE_GPS}${ambulanceId}`;
    await redis.hmset(key, {
      lat: lat.toString(),
      lng: lng.toString(),
      accuracy_m: accuracy_m.toString(),
      speed_kmh: speed_kmh.toString(),
      heading: heading.toString(),
      ts: ts.toString(),
      status: 'live',
      driver_state: normalizedState,
    });
    await redis.expire(key, REDIS_TTL.GPS);

    // Fetch ambulance status + driver once — reused for the WebSocket payload,
    // the Firebase mirror, and so the fleet map can colour-code markers correctly.
    let ambStatus = 'en_route';
    let ambDriverId = driverId || null;
    try {
      const [amb] = await db.query('SELECT status, current_driver_id FROM ambulances WHERE id = ?', [ambulanceId]);
      if (amb) {
        ambStatus = amb.status || ambStatus;
        ambDriverId = amb.current_driver_id || ambDriverId;
      }
    } catch (err) {
      logger.warn('Failed to read ambulance status for GPS update', { ambulanceId, err: err.message });
    }

    // Fire-and-forget Firebase mirror — kept as a fallback transport; WebSocket
    // (handled by the controller) is the primary live channel per spec Section 4.6.
    firebase.updateAmbulancePosition(ambulanceId, {
      ambulance_id: parseInt(ambulanceId),
      lat,
      lng,
      heading,
      speed: speed_kmh,
      status: ambStatus,
      driver_id: ambDriverId,
      updatedAt: Date.now(),
    }).catch(err => logger.warn('Firebase GPS update failed (non-critical)', { ambulanceId, err: err.message }));

    // Persist last-known position on the ambulance row so the fleet map can fall
    // back to it when the live Redis GPS key has expired or between pings — a
    // deployed unit then still shows on the map instead of vanishing.
    db.query(
      'UPDATE ambulances SET last_lat = ?, last_lng = ?, last_heading = ?, last_speed_kmh = ?, last_gps_at = FROM_UNIXTIME(?) WHERE id = ?',
      [lat, lng, heading, speed_kmh, ts, ambulanceId]
    ).catch(err => logger.warn('Failed to persist last ambulance position', { ambulanceId, err: err.message }));

    // Record GPS ping on the driver's active deployment record
    if (driverId) {
      deploymentService.recordGpsPing(driverId).catch(err =>
        logger.warn('Failed to record GPS ping on deployment', { driverId, err: err.message })
      );
    }

    // Find every active assignment for this ambulance so we can (a) record trip
    // history and (b) tell the controller which client(s) to push the live
    // position to (client tracking map). Covers the full in-trip status range.
    // 'accepted' MUST be included: when a driver accepts an assignment the status is
    // set to 'accepted' and the ambulance drives to the scene under that status — the
    // NavigationScreen's first action button jumps straight to 'on_scene'. Excluding
    // 'accepted' here means the client receives NO live ambulance position during the
    // entire en-route phase (the moment they most need it). See spec Section 4.6.1.
    const activeAssignments = await db.query(
      `SELECT da.request_id, r.client_id
       FROM dispatch_assignments da
       JOIN dispatch_requests r ON r.id = da.request_id
       WHERE da.ambulance_id = ? AND da.status IN ('accepted', 'en_route', 'on_scene', 'on_board', 'transporting')`,
      [ambulanceId]
    );

    if (activeAssignments.length) {
      // Record one history row against the most recent active request
      await db.query(
        'INSERT INTO location_history (ambulance_id, request_id, lat, lng, accuracy_m, speed_kmh, heading, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, FROM_UNIXTIME(?))',
        [ambulanceId, activeAssignments[0].request_id, lat, lng, accuracy_m, speed_kmh, heading, ts]
      );
    }

    const clientIds = [...new Set(activeAssignments.map(a => a.client_id).filter(Boolean))];

    return { success: true, status: ambStatus, clientIds };
  } catch (error) {
    logger.error('Location update error:', error.message);
    throw error;
  }
};

const getAmbulanceLocation = async (ambulanceId) => {
  const key = `${REDIS_KEYS.AMBULANCE_GPS}${ambulanceId}`;
  const data = await redis.hgetall(key);

  if (!data || !data.lat) {
    return { ambulanceId, available: false };
  }

  return {
    ambulanceId,
    available: true,
    lat: parseFloat(data.lat),
    lng: parseFloat(data.lng),
    accuracy_m: parseFloat(data.accuracy_m),
    speed_kmh: parseFloat(data.speed_kmh),
    heading: parseFloat(data.heading),
    ts: parseInt(data.ts),
    status: data.status,
  };
};

const getFleetLocations = async (tenantId) => {
  const results = [];
  const liveIds = new Set();
  let cursor = '0';

  const ambulanceIds = tenantId
    ? (await db.query('SELECT id FROM ambulances WHERE tenant_id = ? AND is_active = 1', [tenantId])).map(a => a.id.toString())
    : null;

  do {
    const [nextCursor, keys] = await redis.scan(cursor, `${REDIS_KEYS.AMBULANCE_GPS}*`, 100);
    cursor = nextCursor;

    for (const key of keys) {
      const ambId = key.replace(REDIS_KEYS.AMBULANCE_GPS, '');

      if (ambulanceIds && !ambulanceIds.includes(ambId)) continue;

      const data = await redis.hgetall(key);
      if (data && data.lat) {
        liveIds.add(ambId);
        results.push({
          ambulanceId: ambId,
          lat: parseFloat(data.lat),
          lng: parseFloat(data.lng),
          heading: parseFloat(data.heading),
          speed_kmh: parseFloat(data.speed_kmh),
          // data.status is the Redis liveness flag ('live'); the meaningful
          // operational state for map colour-coding is driver_state.
          status: data.driver_state || data.status,
          ts: parseInt(data.ts),
          stale: false,
        });
      }
    }
  } while (cursor !== '0');

  // Fallback: for active ambulances that have a last-known position in the DB but
  // no live Redis GPS (key expired, or app paused between pings), still surface
  // their last position so the map shows the unit — flagged stale so the UI can
  // dim/age the marker. Covers deployed/on-duty units whose live ping lapsed.
  //
  // CRITICAL: only surface RECENT last-known positions (within FLEET_FALLBACK_MAX_AGE_S).
  // Without this freshness cap the map plots a unit at a position left over from days
  // ago (an old trip, or a coordinate written by a test run) as though it were live —
  // the unit then appears "far from its real location". An ambulance whose last fix is
  // older than the cap is no longer meaningfully on the map and is omitted until it
  // streams fresh GPS again.
  // An ambulance with an ACTIVE deployment is on duty — the operator must always see
  // it on the map. If its live Redis GPS lapsed (app backgrounded, brief signal loss,
  // key TTL expired) we surface its last-known DB position flagged `stale` REGARDLESS of
  // age, so a deployed unit never silently vanishes (the previous flat 900 s cap hid
  // deployed-but-idle units → "deployed & available but not on the map"). For units
  // WITHOUT an active deployment we keep the freshness cap so an ancient/leftover
  // position is not resurrected as if the unit were on duty.
  const fallbackRows = await db.query(
    `SELECT a.id, a.status, a.last_lat, a.last_lng, a.last_heading, a.last_speed_kmh,
            UNIX_TIMESTAMP(a.last_gps_at) AS last_ts,
            (d.id IS NOT NULL) AS deployed
     FROM ambulances a
     LEFT JOIN deployments d ON d.ambulance_id = a.id AND d.status = 'active'
     WHERE a.is_active = 1 AND a.last_lat IS NOT NULL AND a.last_lng IS NOT NULL
       AND a.last_gps_at IS NOT NULL
       AND (
         d.id IS NOT NULL
         OR (a.last_gps_at >= (NOW() - INTERVAL ? SECOND)
             AND (a.status <> 'offline' OR a.current_driver_id IS NOT NULL))
       )
       ${tenantId ? 'AND a.tenant_id = ?' : ''}`,
    tenantId ? [FLEET_FALLBACK_MAX_AGE_S, tenantId] : [FLEET_FALLBACK_MAX_AGE_S]
  );
  for (const row of fallbackRows) {
    if (liveIds.has(row.id.toString())) continue;
    results.push({
      ambulanceId: row.id.toString(),
      lat: parseFloat(row.last_lat),
      lng: parseFloat(row.last_lng),
      heading: row.last_heading != null ? parseFloat(row.last_heading) : 0,
      speed_kmh: row.last_speed_kmh != null ? parseFloat(row.last_speed_kmh) : 0,
      status: row.status,
      ts: row.last_ts ? parseInt(row.last_ts) : null,
      stale: true,
      deployed: !!row.deployed,
    });
  }

  // Flag units with an OPEN high/critical incident. Dispatch already excludes these
  // (dispatchEngine), but they otherwise look identical to a healthy "available" unit
  // on the fleet map — so a fleet manager can't see WHY a unit isn't responding. This
  // surfaces it: the map can render an impaired/out-of-service marker.
  if (results.length) {
    const ids = results.map(r => r.ambulanceId);
    const incRows = await db.query(
      `SELECT DISTINCT ambulance_id, MAX(severity) AS severity FROM incident_reports
        WHERE ambulance_id IN (${ids.map(() => '?').join(',')})
          AND severity IN ('high','critical')
          AND resolution_status NOT IN ('resolved','closed')
        GROUP BY ambulance_id`,
      ids
    );
    const incMap = new Map(incRows.map(r => [String(r.ambulance_id), r.severity]));
    for (const r of results) {
      if (incMap.has(String(r.ambulanceId))) {
        r.incident = true;
        r.incidentSeverity = incMap.get(String(r.ambulanceId));
      }
    }
  }

  return results;
};

const updateClientLocation = async ({ clientId, requestId, lat, lng, accuracy_m, ts }) => {
  const key = `${REDIS_KEYS.CLIENT_GPS}${clientId}`;
  await redis.hmset(key, {
    lat: lat.toString(),
    lng: lng.toString(),
    accuracy_m: accuracy_m.toString(),
    ts: ts.toString(),
    requestId: requestId.toString(),
  });
  await redis.expire(key, REDIS_TTL.CLIENT_GPS);

  // Find drivers + owning tenant(s) for this request's active assignments so the
  // controller can push the client's live position to (a) the assigned driver(s)
  // and (b) the hospital-admin / fleet maps for that tenant.
  // Include 'accepted' — the driver is already en route to the scene under this
  // status, so they must receive the client's live position during the approach.
  const assignments = await db.query(
    `SELECT driver_id, tenant_id FROM dispatch_assignments
     WHERE request_id = ? AND status IN ('accepted', 'en_route', 'on_scene', 'on_board', 'transporting')`,
    [requestId]
  );

  return {
    driverIds: [...new Set(assignments.map(a => a.driver_id).filter(Boolean))],
    tenantIds: [...new Set(assignments.map(a => a.tenant_id).filter(Boolean))],
  };
};

module.exports = {
  updateLocation,
  updateClientLocation,
  getAmbulanceLocation,
  getFleetLocations,
};
