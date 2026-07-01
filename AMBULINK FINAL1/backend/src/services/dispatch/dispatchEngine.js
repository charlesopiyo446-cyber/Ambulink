const db = require('../../config/database');
const redis = require('../../config/redis');
const firebase = require('../../config/firebase');
const haversine = require('./haversine');
const distanceMatrix = require('./distanceMatrix');
const collisionGuard = require('./collisionGuard');
const escalationManager = require('./escalationManager');
const zeroUnitsFallback = require('./zeroUnitsFallback');
const fcmService = require('../notification/fcmService');
const availabilityService = require('../availability/availabilityService');
const wsServer = require('../../websocket/wsServer');
const logger = require('../../config/logger');
const env = require('../../config/env');
const { ConflictError } = require('../../utils/errorClasses');
const {
  REDIS_KEYS,
  GPS_ACCURACY_THRESHOLD_M,
  DEPLOYMENT_GPS_STALE_THRESHOLD_S,
  GPS_STALENESS_BY_STATE,
  ESCALATION_DELAY_MS,
  ESCALATION_DELAY_EMERGENCY_MS,
  ADMIN_ACK_DELAY_EMERGENCY_MS,
  ESCALATION_MAX_ATTEMPTS,
  MAX_DISPATCH_DISTANCE_KM,
} = require('../../config/constants');

// Per spec Section 4.2.1: emergencies escalate after 60 s per driver; scheduled
// (non-emergency) requests keep the relaxed 3-min window.
const escalationDelayFor = (request) =>
  request?.request_type === 'emergency' ? ESCALATION_DELAY_EMERGENCY_MS : ESCALATION_DELAY_MS;

// Change Set A: the approval gate applies ONLY to emergencies, and only when the
// EMERGENCY_APPROVAL_GATE flag is on. When off, behaviour is the legacy
// simultaneous driver+admin notify (fully backward compatible).
const gateActive = (request) =>
  !!env.features.emergencyApprovalGate && request?.request_type === 'emergency';

// Has a tenant already been approved for this incident? Approval is cached
// per-(request, tenant): once granted, every ambulance of that tenant is covered,
// so same-tenant driver retries need no re-approval (workflow Phase 6-B1).
const isTenantApproved = async (requestId, tenantId) => {
  if (!tenantId) return false;
  const rows = await db.query(
    'SELECT 1 FROM request_tenant_approvals WHERE request_id = ? AND tenant_id = ? LIMIT 1',
    [requestId, tenantId]
  );
  return rows.length > 0;
};

// Can this tenant ACT on an APPROVE RELEASE for this request right now?
//   • gate off / non-emergency → no approval needed,
//   • tenant already approved this incident → its next unit goes straight to the driver,
//   • else there must be ≥1 reachable (active, not-Busy) admin to approve.
// When false we must NOT park a `pending_approval` on this tenant (nobody could action
// it — it would only burn the 60 s window); the caller skips to the next-nearest unit
// whose tenant CAN approve. countReachableAdmins is DB+Redis (no WebSocket) so it is
// correct in any process. An availability lookup error never blocks dispatch.
const canOfferToTenant = async (request, tenantId) => {
  if (!gateActive(request)) return true;
  if (await isTenantApproved(request.id, tenantId)) return true;
  try {
    return (await availabilityService.countReachableAdmins(tenantId)) > 0;
  } catch (_) {
    return true;
  }
};

const TERMINAL_REQUEST_STATUSES = ['accepted', 'in_progress', 'transporting', 'completed', 'cancelled', 'cancelled_admin', 'failed'];

/**
 * Shared escalation: pick the NEXT-NEAREST eligible unit that has NOT already been tried
 * for this request and offer it. Tenant-first (an already-approved tenant's unit goes
 * straight to its driver; otherwise a fresh APPROVE RELEASE), and units whose tenant has
 * NO reachable admin are skipped so the request is never parked on an unactionable
 * approval. Bounded by ESCALATION_MAX_ATTEMPTS → zero-units fallback.
 *
 * Used by BOTH the 60 s admin/driver timeout (escalationWorker) and an admin DECLINE
 * (requestService.declineRequest) — so decline escalates instantly with identical logic.
 */
const escalateToNextNearest = async (requestId, escalationLevel = 1) => {
  const [request] = await db.query('SELECT * FROM dispatch_requests WHERE id = ?', [requestId]);
  if (!request || TERMINAL_REQUEST_STATUSES.includes(request.status)) return { skipped: true };

  if (escalationLevel >= ESCALATION_MAX_ATTEMPTS) {
    logger.warn('Max escalation attempts reached, triggering zero units fallback', { requestId, escalationLevel });
    await zeroUnitsFallback.handle(requestId);
    return { escalated: true, maxLevel: true };
  }

  const now = Math.floor(Date.now() / 1000);
  const deployedRows = await db.query(
    `SELECT d.ambulance_id as id, d.driver_id, a.tenant_id
       FROM deployments d
       JOIN ambulances a ON d.ambulance_id = a.id
      WHERE d.status = 'active'
        AND a.status = 'available'
        AND a.is_active = 1
        AND d.ambulance_id NOT IN (SELECT ambulance_id FROM dispatch_assignments WHERE request_id = ?)
        AND NOT EXISTS (
          SELECT 1 FROM incident_reports ir
          WHERE ir.ambulance_id = a.id
            AND ir.severity IN ('high','critical')
            AND ir.resolution_status NOT IN ('resolved','closed')
        )
      LIMIT 15`,
    [requestId]
  );

  const ranked = [];
  for (const row of deployedRows) {
    const gps = await redis.hgetall(`${REDIS_KEYS.AMBULANCE_GPS}${row.id}`);
    if (!gps || !gps.lat || !gps.ts) continue;
    if (now - parseInt(gps.ts) > DEPLOYMENT_GPS_STALE_THRESHOLD_S) continue;
    if (await collisionGuard.isAmbulanceLocked(row.id)) continue;
    const dist = haversine.calculateDistance(request.scene_lat, request.scene_lng, parseFloat(gps.lat), parseFloat(gps.lng));
    // Distance ceiling: a unit beyond MAX_DISPATCH_DISTANCE_KM is never a useful
    // escalation candidate — skip it (the request falls to the no-units fallback).
    if (dist > MAX_DISPATCH_DISTANCE_KM) continue;
    ranked.push({ id: row.id, driver_id: row.driver_id, tenant_id: row.tenant_id, haversine_dist_km: dist });
  }
  ranked.sort((a, b) => a.haversine_dist_km - b.haversine_dist_km);

  let toDispatch;
  if (gateActive(request)) {
    // Keep only units we can actually act on: an already-approved tenant, or a tenant
    // with a reachable admin. Nearest already-approved tenant first (→ driver, no
    // re-approval); otherwise the nearest approvable unit (→ fresh APPROVE RELEASE).
    const approvedRows = await db.query('SELECT tenant_id FROM request_tenant_approvals WHERE request_id = ?', [requestId]);
    const approvedTenants = new Set(approvedRows.map(r => String(r.tenant_id)));
    const offerable = [];
    for (const c of ranked) {
      if (approvedTenants.has(String(c.tenant_id))) { offerable.push(c); continue; }
      try { if ((await availabilityService.countReachableAdmins(c.tenant_id)) > 0) offerable.push(c); }
      catch (_) { offerable.push(c); }
    }
    if (offerable.length === 0) {
      logger.warn('No approvable candidate for escalation (no reachable admins / no units)', { requestId });
      await zeroUnitsFallback.handle(requestId);
      return { escalated: true, noCandidates: true };
    }
    const nearestApproved = offerable.find(c => approvedTenants.has(String(c.tenant_id)));
    toDispatch = [nearestApproved || offerable[0]]; // exactly one unit per step
  } else {
    if (ranked.length === 0) {
      await zeroUnitsFallback.handle(requestId);
      return { escalated: true, noCandidates: true };
    }
    toDispatch = ranked.slice(0, 3);
  }

  await dispatchToSpecificAmbulances(requestId, toDispatch, escalationLevel + 1);
  logger.info('Escalated to next nearest', { requestId, escalationLevel, candidates: toDispatch.length, nextAmbulanceId: toDispatch[0]?.id });
  return { escalated: true, candidatesNotified: toDispatch.length };
};

/**
 * Main dispatch entry point.
 * Selects the closest N deployed ambulances (across all tenants) and assigns them.
 * Per-ambulance Redis locks prevent the same unit being dispatched to two requests.
 */
const dispatch = async (requestId, retryCount = 0) => {
  try {
    const [request] = await db.query(
      'SELECT * FROM dispatch_requests WHERE id = ?',
      [requestId]
    );
    if (!request) throw new Error('Request not found');
    // Guard: request may have been cancelled while we were awaiting Google Maps
    if (!['pending', 'pending_no_units'].includes(request.status)) {
      logger.info('Dispatch skipped — request no longer pending', { requestId, status: request.status });
      return { success: false, reason: 'request_not_pending' };
    }
    // Guard: the nearest-ambulance engine is for EMERGENCIES only. Scheduled
    // (non_emergency) bookings are not location/speed sensitive — they are
    // assigned manually to a specific ambulance by an admin/fleet manager, so
    // they must never be auto-dispatched to the nearest unit.
    if (request.request_type && request.request_type !== 'emergency') {
      logger.info('Dispatch skipped — non-emergency request is manually assigned', { requestId, type: request.request_type });
      return { success: false, reason: 'non_emergency_manual_assignment' };
    }

    const needed = request.ambulances_needed || 1;
    const activeAmbulances = await getActiveAmbulances();

    if (activeAmbulances.length === 0) {
      logger.warn('No ambulances available', { requestId });
      await zeroUnitsFallback.handle(requestId, retryCount);
      return { success: false, reason: 'no_units_available' };
    }

    const candidates = await rankCandidates(
      { lat: request.scene_lat, lng: request.scene_lng },
      activeAmbulances,
      needed
    );

    const assignments = [];
    let primaryAmbulanceId = null;

    for (const candidate of candidates) {
      if (assignments.length >= needed) break;

      // Approval gate: skip the nearest unit if its owning tenant has NO reachable admin
      // to approve the release (and isn't already approved) — parking a pending_approval
      // there would only burn the 60 s window. Offer the next-nearest tenant that CAN act.
      if (!(await canOfferToTenant(request, candidate.tenantId))) {
        logger.info('Skipping nearest unit — owning tenant has no reachable admin to approve', { requestId, ambulanceId: candidate.ambulanceId, tenantId: candidate.tenantId });
        continue;
      }

      // Atomically claim this ambulance for this request.
      // If another dispatch won the race, skip to the next candidate.
      const locked = await collisionGuard.lockAmbulance(candidate.ambulanceId, requestId);
      if (!locked) {
        logger.warn('Ambulance already locked by another request, skipping', {
          ambulanceId: candidate.ambulanceId,
          requestId,
        });
        continue;
      }

      try {
        const assignmentId = await offerCandidate(request, candidate, 1);
        assignments.push({ assignmentId, ambulanceId: candidate.ambulanceId });
        if (!primaryAmbulanceId) primaryAmbulanceId = candidate.ambulanceId;
      } catch (err) {
        // Assignment failed — release the lock so the ambulance stays available
        await collisionGuard.releaseAmbulanceLock(candidate.ambulanceId).catch(() => {});
        logger.error('Failed to create assignment for candidate', {
          ambulanceId: candidate.ambulanceId,
          err: err.message,
        });
      }
    }

    if (assignments.length === 0) {
      logger.warn('Could not lock any ambulances', { requestId });
      await zeroUnitsFallback.handle(requestId, retryCount);
      return { success: false, reason: 'no_units_available' };
    }

    // Per-request lock (backward compat — tracks primary ambulance)
    await collisionGuard.setLock(requestId, primaryAmbulanceId);

    // Fire-and-forget: Firebase is real-time display only; don't block dispatch completion.
    firebase.updateRequestStatus(requestId, {
      status: 'pending',
      assignedAmbulances: assignments.map(a => a.ambulanceId),
      slotsNeeded: needed,
      slotsAssigned: assignments.length,
    }).catch(err => logger.warn('Firebase request status update failed', { requestId, err: err.message }));

    logger.info('Dispatch completed', { requestId, assignmentsCreated: assignments.length, needed });
    return { success: true, assignmentsCreated: assignments.length };
  } catch (error) {
    logger.error('Dispatch error:', error.message);
    throw error;
  }
};

/**
 * Returns all ambulances that have an active deployment and fresh GPS.
 * Only these are eligible for dispatch — avoids offline/driverless units.
 */
const getActiveAmbulances = async () => {
  const now = Math.floor(Date.now() / 1000);

  const FUEL_MIN = 20;
  // Eligibility for "nearest" selection:
  //  - active deployment, status 'available' (a unit on a trip is en_route/
  //    transporting → excluded until the driver confirms completion → 'available'),
  //  - is_active, enough fuel, valid insurance,
  //  - AND no OPEN high/critical incident reported (vehicle flagged unusable to the
  //    fleet manager) — excluded even if the driver/fleet forgot to undeploy it.
  const deployedAmbulances = await db.query(
    `SELECT d.ambulance_id, d.driver_id, a.tenant_id
     FROM deployments d
     JOIN ambulances a ON d.ambulance_id = a.id
     WHERE d.status = 'active'
       AND a.status = 'available'
       AND a.is_active = 1
       AND (a.fuel_level IS NULL OR a.fuel_level >= ?)
       AND (a.insurance_expiry IS NULL OR a.insurance_expiry >= CURDATE())
       AND NOT EXISTS (
         SELECT 1 FROM incident_reports ir
         WHERE ir.ambulance_id = a.id
           AND ir.severity IN ('high','critical')
           AND ir.resolution_status NOT IN ('resolved','closed')
       )`,
    [FUEL_MIN]
  );

  if (deployedAmbulances.length === 0) return [];

  const candidates = [];
  for (const row of deployedAmbulances) {
    // Skip if already dispatched to another request
    if (await collisionGuard.isAmbulanceLocked(row.ambulance_id)) continue;

    const gpsKey = `${REDIS_KEYS.AMBULANCE_GPS}${row.ambulance_id}`;
    const data = await redis.hgetall(gpsKey);
    if (!data || !data.lat || !data.ts) continue;

    // Per spec Section 4.5: use state-specific staleness threshold
    const driverState = data.driver_state || 'available';
    const stalenessThreshold = GPS_STALENESS_BY_STATE[driverState] ?? DEPLOYMENT_GPS_STALE_THRESHOLD_S;
    const age = now - parseInt(data.ts || 0);
    if (age > stalenessThreshold) continue;

    candidates.push({
      ambulanceId: row.ambulance_id.toString(),
      driverId: row.driver_id,
      tenantId: row.tenant_id,
      lat: parseFloat(data.lat),
      lng: parseFloat(data.lng),
      accuracy_m: parseFloat(data.accuracy_m || 50),
      driverState,
    });
  }

  return candidates;
};

const rankCandidates = async (sceneLocation, ambulances, needed) => {
  const withHaversine = ambulances.map(amb => ({
    ...amb,
    haversine_dist_km: haversine.calculateDistance(
      sceneLocation.lat,
      sceneLocation.lng,
      amb.lat,
      amb.lng
    ),
  }))
    // Distance ceiling: never dispatch a unit farther than MAX_DISPATCH_DISTANCE_KM
    // (straight-line) — a far-away ambulance is not a useful emergency response.
    .filter(amb => amb.haversine_dist_km <= MAX_DISPATCH_DISTANCE_KM);

  withHaversine.sort((a, b) => a.haversine_dist_km - b.haversine_dist_km);

  // Fetch more candidates than needed to absorb lock collisions
  const topCandidates = withHaversine.slice(0, Math.min(needed * 6, 20));

  const distances = await distanceMatrix.getDistances(
    sceneLocation,
    topCandidates.map(c => ({ lat: c.lat, lng: c.lng }))
  );

  if (distances) {
    topCandidates.forEach((candidate, index) => {
      if (distances[index] && distances[index].status === 'OK') {
        candidate.road_dist_km = distances[index].distance_m / 1000;
        candidate.road_duration_s = distances[index].duration_s;
      }
    });
    topCandidates.sort((a, b) => (a.road_duration_s || 999999) - (b.road_duration_s || 999999));
  }

  return topCandidates;
};

/**
 * Change Set A — gate-aware offer. Decides whether the next nearest candidate goes
 * STRAIGHT to the driver (its tenant is already approved for this incident, or the
 * gate is off / request is non-emergency) or first needs a tenant-admin APPROVE
 * AMBULANCE RELEASE (creates a `pending_approval` assignment + admin approval alert).
 * Either way it schedules exactly one BullMQ timer so no state idles without a timer.
 */
const offerCandidate = async (request, candidate, escalationLevel = 1) => {
  const requestId = request.id;
  // Resolve the owning tenant (present on dispatch() candidates; looked up otherwise).
  let tenantId = candidate.tenantId;
  if (!tenantId) {
    const [a] = await db.query('SELECT tenant_id FROM ambulances WHERE id = ?', [candidate.ambulanceId]);
    tenantId = a?.tenant_id;
    candidate.tenantId = tenantId;
  }

  const approved = !gateActive(request) || await isTenantApproved(requestId, tenantId);
  const status = approved ? 'notified' : 'pending_approval';

  // createAssignment is atomic against a concurrent cancel/complete (it locks the
  // request row and aborts if the request is no longer dispatchable). If the request
  // terminated while dispatch was ranking (a fire-and-forget dispatch can take seconds),
  // this throws and the caller releases the ambulance lock — no orphaned assignment.
  const assignmentId = await createAssignment(requestId, candidate, { status, escalationLevel });

  if (approved) {
    // Driver popup (+ owning-tenant admin alert) — workflow Phase 5.
    await sendNotification(candidate, request, assignmentId);
  } else {
    // Admin APPROVE AMBULANCE RELEASE popup only — driver is NOT notified yet (Phase 3).
    await requestTenantApproval(tenantId, request, candidate, assignmentId);
  }

  // One timer per state: driver-acceptance window if released, else admin-approval window.
  const delayMs = approved ? escalationDelayFor(request) : ADMIN_ACK_DELAY_EMERGENCY_MS;
  const phase = approved ? 'driver_ack' : 'admin_ack';
  const jobId = await escalationManager.scheduleEscalation(requestId, assignmentId, escalationLevel, null, delayMs, phase);
  await db.query('UPDATE dispatch_assignments SET bullmq_job_id = ? WHERE id = ?', [jobId, assignmentId]);

  return assignmentId;
};

// A request may receive a new assignment only while it is still awaiting dispatch.
// Anything else (terminal, or already fully accepted/in-trip) must NOT get a new unit.
const DISPATCHABLE_STATUSES = ['pending', 'pending_no_units', 'partially_accepted'];

const createAssignment = async (requestId, candidate, opts = {}) => {
  const { status = 'notified', escalationLevel = 1 } = opts;
  const [ambulance] = await db.query(
    'SELECT tenant_id, current_driver_id FROM ambulances WHERE id = ?',
    [candidate.ambulanceId]
  );
  // Determine the request's originating tenant via client's tenant
  const [clientTenantRow] = await db.query(
    'SELECT u.tenant_id FROM dispatch_requests r JOIN users u ON r.client_id = u.id WHERE r.id = ?',
    [requestId]
  );

  // Flag cross-tenant dispatch (ambulance's tenant differs from client's tenant)
  const isCrossTenant = (clientTenantRow?.tenant_id && ambulance.tenant_id !== clientTenantRow.tenant_id) ? 1 : 0;

  // Create the assignment ATOMICALLY w.r.t. a concurrent cancel/complete. dispatch()
  // runs fire-and-forget AFTER the HTTP response, and its candidate ranking can take
  // seconds (Google Maps). A cancel landing in that window would otherwise leave this
  // INSERT orphaned on a terminal request — and because every dispatch/assignment query
  // excludes ambulances with an open assignment, the unit would be permanently locked
  // out of all future dispatch. Locking the request row FOR UPDATE serialises against
  // cancelRequest (which also locks it): either we read the terminal status and abort,
  // or cancel sees our committed row and cancels it. Same guard covers a recovered
  // pending_no_units request being restored to 'pending' (so admin approve / driver
  // confirm work) — done in the same transaction so it can't race either.
  const insertId = await db.transaction(async (conn) => {
    const [[reqRow]] = await conn.query(
      'SELECT status FROM dispatch_requests WHERE id = ? FOR UPDATE',
      [requestId]
    );
    if (!reqRow) {
      const e = new ConflictError('Request not found for assignment');
      e.code = 'REQUEST_NOT_DISPATCHABLE';
      throw e;
    }
    if (!DISPATCHABLE_STATUSES.includes(reqRow.status)) {
      const e = new ConflictError(`Request is no longer dispatchable (status=${reqRow.status})`);
      e.code = 'REQUEST_NOT_DISPATCHABLE';
      throw e;
    }

    const [result] = await conn.query(
      `INSERT INTO dispatch_assignments
      (request_id, ambulance_id, driver_id, tenant_id, is_cross_tenant, cross_tenant_approved,
       status, haversine_dist_km, road_dist_km, road_duration_s, notified_at, escalation_level)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?, ?, NOW(), ?)`,
      [
        requestId,
        candidate.ambulanceId,
        ambulance.current_driver_id,
        ambulance.tenant_id,
        isCrossTenant,
        status,
        candidate.haversine_dist_km ?? null,
        candidate.road_dist_km || null,
        candidate.road_duration_s || null,
        escalationLevel,
      ]
    );

    // Restore a recovered pending_no_units request to 'pending' so acceptRequest (which
    // matches only pending/partially_accepted) doesn't 404 on the now-assignable unit.
    if (reqRow.status === 'pending_no_units') {
      await conn.query("UPDATE dispatch_requests SET status = 'pending' WHERE id = ?", [requestId]);
    }

    return result.insertId;
  });

  // Legacy cross-tenant info ping — only when NOT releasing through the approval gate
  // (the gate's own approval alert already informs the owning tenant's admins).
  if (isCrossTenant && status === 'notified') {
    notifyCrossTenantAdmins(ambulance.tenant_id, requestId, candidate).catch(err =>
      logger.warn('Cross-tenant admin notification failed', { err: err.message })
    );
  }

  return insertId;
};

/**
 * Workflow Phase 3 — fan an APPROVE AMBULANCE RELEASE request out to the owning
 * tenant's admins (reuses notifyTenantAdmins: WS emergency_admin_alert + FCM,
 * skipping Busy admins). The driver is deliberately NOT notified here.
 */
const requestTenantApproval = async (tenantId, request, candidate, assignmentId) => {
  let clientName = '';
  try {
    const [c] = await db.query('SELECT full_name FROM users WHERE id = ?', [request.client_id]);
    clientName = c?.full_name ? String(c.full_name).split(' ')[0] : '';
  } catch (_) { /* best-effort */ }

  const roadKm = candidate.road_dist_km
    ? Number(parseFloat(candidate.road_dist_km).toFixed(2))
    : Number((candidate.haversine_dist_km || 0).toFixed(2));
  const etaMin = candidate.road_duration_s ? Math.round(candidate.road_duration_s / 60) : null;

  const payload = {
    requestId: request.id,
    assignmentId,
    ambulanceId: Number(candidate.ambulanceId),
    tenantId,
    sceneLat: request.scene_lat,
    sceneLng: request.scene_lng,
    distanceKm: Number((candidate.haversine_dist_km || 0).toFixed(2)),
    roadDistanceKm: roadKm,
    etaMinutes: etaMin,
    emergencyType: request.emergency_type || 'general',
    notes: request.notes || '',
    clientName,
    requestType: request.request_type || 'emergency',
    requiresApproval: true,
    action: 'approval_request',
  };
  await notifyTenantAdmins(tenantId, payload);
  logger.info('Tenant approval requested', { requestId: request.id, tenantId, assignmentId });
};

const notifyCrossTenantAdmins = async (receivingTenantId, requestId, candidate) => {
  const admins = await db.query(
    `SELECT id FROM users WHERE tenant_id = ? AND role IN ('hospital_admin','hospital_sysadmin') AND is_active = 1`,
    [receivingTenantId]
  );
  if (!admins.length) return;

  const [originTenant] = await db.query(
    `SELECT t.name FROM tenants t JOIN users u ON u.tenant_id = t.id JOIN dispatch_requests r ON r.client_id = u.id WHERE r.id = ?`,
    [requestId]
  );
  const etaMin = candidate.road_duration_s ? Math.round(candidate.road_duration_s / 60) : '?';
  const adminIds = admins.map(a => a.id);

  await fcmService.sendMulticast(adminIds, {
    notification: {
      title: 'Cross-Tenant Dispatch',
      body: `Emergency from ${originTenant?.name ?? 'another provider'} — ETA ${etaMin} min. Your ambulance was dispatched.`,
    },
    data: { type: 'cross_tenant_dispatch', requestId: String(requestId) },
  }).catch(() => {});
};

// Redis flag set when an admin marks themselves "Busy" (unreachable). Such admins
// are skipped by the emergency fan-out so the alert reaches their AVAILABLE
// colleagues instead (and, if none accept within the 60 s window, the escalation
// worker moves on to the next-nearest ambulance).
const ADMIN_BUSY_KEY = (userId) => `ambulink:admin:busy:${userId}`;

/**
 * Fan a new-emergency alert out to a tenant's admins over WebSocket, SKIPPING any
 * admin who has flagged themselves Busy. Targets admins individually (not the whole
 * tenant socket set) so the busy filter can be applied per-admin.
 */
const notifyTenantAdmins = async (tenantId, payload) => {
  try {
    const admins = await db.query(
      `SELECT id FROM users
       WHERE tenant_id = ? AND role IN ('hospital_admin','hospital_sysadmin') AND is_active = 1`,
      [tenantId]
    );
    const km = payload?.roadDistanceKm ?? payload?.distanceKm;
    const who = payload?.clientName ? `Patient ${payload.clientName}` : 'New emergency';
    const body = `${who}${km != null ? ` — ${Number(km).toFixed(1)} km away` : ''}. Tap to respond.`;

    const pushedTo = [];
    for (const a of admins) {
      let busy = null;
      try { busy = await redis.get(ADMIN_BUSY_KEY(a.id)); } catch (_) {}
      if (busy) continue; // admin is unavailable — covered by colleagues

      // 1) Real-time WebSocket push (instant when the socket is healthy).
      const delivered = wsServer.pushToUser(a.id, 'emergency_admin_alert', payload);
      pushedTo.push({ id: a.id, delivered });

      // 2) FCM fallback — admins, unlike drivers, had NO push fallback, so a flaky
      //    WebSocket meant a missed alert. Send the same alert over FCM so it arrives
      //    reliably (foreground, background, or locked) regardless of socket health.
      fcmService.sendPushNotification(a.id, {
        notification: { title: 'New Emergency Request', body },
        data: {
          action: 'admin_alert',
          requestId: String(payload?.requestId ?? ''),
          emergencyType: payload?.emergencyType || 'general',
          clientName: payload?.clientName || '',
          distanceKm: km != null ? String(km) : '',
          critical: 'true',
        },
      }).catch(() => {});
    }
    logger.info('notifyTenantAdmins', { tenantId, requestId: payload?.requestId, admins: admins.map(a => a.id), pushedTo });
  } catch (err) {
    logger.warn('notifyTenantAdmins failed', { tenantId, err: err.message });
  }
};

const sendNotification = async (candidate, request, assignmentId) => {
  // Defensive: distance fields may arrive as MySQL DECIMAL strings (e.g. from the
  // approval-release path). Coerce to numbers so the .toFixed() calls below are safe.
  candidate.haversine_dist_km = candidate.haversine_dist_km != null ? Number(candidate.haversine_dist_km) : 0;
  if (candidate.road_dist_km != null) candidate.road_dist_km = Number(candidate.road_dist_km);
  if (candidate.road_duration_s != null) candidate.road_duration_s = Number(candidate.road_duration_s);

  // Fetch the assigned driver AND the ambulance's tenant in one go — the tenant is
  // needed to fan the real-time alert out to that tenant's admins only.
  const [amb] = await db.query(
    'SELECT current_driver_id AS driver_id, tenant_id FROM ambulances WHERE id = ?',
    [candidate.ambulanceId]
  );
  const driverId = amb?.driver_id;
  const tenantId = amb?.tenant_id;

  // Short client name + a human-readable scene label so the alert UI can show
  // WHO needs help and WHERE (spec Section 4.6.2 alert detail).
  let clientName = '';
  try {
    const [c] = await db.query('SELECT full_name FROM users WHERE id = ?', [request.client_id]);
    clientName = c?.full_name ? String(c.full_name).split(' ')[0] : '';
  } catch (_) { /* name is best-effort */ }

  // Per spec Section 4.6.2: include road_distance_km and eta_minutes so the
  // RequestAlertScreen can display both values.
  const roadKm = candidate.road_dist_km
    ? parseFloat(candidate.road_dist_km).toFixed(2)
    : (candidate.haversine_dist_km || 0).toFixed(2);
  const etaMin = candidate.road_duration_s
    ? String(Math.round(candidate.road_duration_s / 60))
    : '';
  const sceneLabel = (request.scene_lat != null && request.scene_lng != null)
    ? `${Number(request.scene_lat).toFixed(4)}, ${Number(request.scene_lng).toFixed(4)}`
    : '';

  // Real-time, FCM-INDEPENDENT alert. FCM may not deliver on a LAN/USB build with
  // no valid push token, so we also push over the WebSocket. It is TARGETED — only
  // the assigned driver (pushToUser) and the ambulance's own tenant admins
  // (pushToTenant) receive it, preserving tenant data isolation.
  const wsPayload = {
    requestId: request.id,
    ambulanceId: Number(candidate.ambulanceId),
    assignmentId,
    sceneLat: request.scene_lat,
    sceneLng: request.scene_lng,
    distanceKm: Number((candidate.haversine_dist_km || 0).toFixed(2)),
    roadDistanceKm: roadKm ? Number(roadKm) : null,
    etaMinutes: etaMin ? Number(etaMin) : null,
    emergencyType: request.emergency_type || 'general',
    notes: request.notes || '',
    clientName,
    sceneLabel,
    requestType: request.request_type || 'emergency',
  };
  try {
    if (driverId) wsServer.pushToUser(driverId, 'emergency_dispatch', wsPayload);
    if (tenantId) await notifyTenantAdmins(tenantId, wsPayload);
  } catch (err) {
    logger.warn('WS emergency alert push failed (dispatch continues)', { requestId: request.id, err: err.message });
  }

  if (driverId) {
    const distanceLabel = candidate.road_dist_km
      ? `${parseFloat(candidate.road_dist_km).toFixed(1)} km`
      : `${(candidate.haversine_dist_km || 0).toFixed(1)} km`;
    const etaLabel = etaMin ? ` — ETA ~${etaMin} min` : '';

    fcmService.sendPushNotification(driverId, {
      notification: {
        title: 'Emergency Dispatch',
        body: `Patient needs help — ${distanceLabel} away${etaLabel}`,
      },
      data: {
        requestId: request.id.toString(),
        ambulanceId: candidate.ambulanceId.toString(),
        assignmentId: assignmentId.toString(),
        action: 'dispatch_request',
        sceneLat: request.scene_lat.toString(),
        sceneLng: request.scene_lng.toString(),
        // haversine for quick pre-sort; road values for display on RequestAlertScreen
        distanceKm: (candidate.haversine_dist_km || 0).toFixed(2),
        roadDistanceKm: roadKm,
        etaMinutes: etaMin,
        emergencyType: request.emergency_type || 'general',
        notes: request.notes || '',
        clientName,
        sceneLabel,
      },
    }).catch(err => logger.warn('FCM notification failed (dispatch continues)', { driverId, err: err.message }));
  }
};

/**
 * Dispatches to a specific list of ambulances (used by escalation and force-dispatch).
 * Still respects per-ambulance locks.
 */
const dispatchToSpecificAmbulances = async (requestId, ambulances, escalationLevel) => {
  try {
    const [request] = await db.query(
      'SELECT * FROM dispatch_requests WHERE id = ?',
      [requestId]
    );
    if (!request) throw new Error('Request not found');

    const assignments = [];

    for (const ambulance of ambulances) {
      // Skip if another request just grabbed this ambulance
      const locked = await collisionGuard.lockAmbulance(ambulance.id, requestId);
      if (!locked) {
        logger.warn('Ambulance locked during escalation dispatch, skipping', {
          ambulanceId: ambulance.id,
          requestId,
        });
        continue;
      }

      let haversine_dist_km = null;
      try {
        const gps = await redis.hgetall(`${REDIS_KEYS.AMBULANCE_GPS}${ambulance.id}`);
        if (gps && gps.lat && gps.lng) {
          haversine_dist_km = haversine.calculateDistance(
            request.scene_lat, request.scene_lng,
            parseFloat(gps.lat), parseFloat(gps.lng)
          );
        }
      } catch (_) {}

      try {
        // Gate-aware: an already-approved tenant's unit goes straight to the driver
        // (workflow Phase 6-B1, no re-approval); a new tenant needs admin approval first.
        const assignmentId = await offerCandidate(
          request,
          {
            ambulanceId: ambulance.id,
            tenantId: ambulance.tenant_id,
            haversine_dist_km: haversine_dist_km || 0,
          },
          escalationLevel
        );
        assignments.push(assignmentId);
      } catch (err) {
        await collisionGuard.releaseAmbulanceLock(ambulance.id).catch(() => {});
        logger.error('Failed to create escalation assignment', { ambulanceId: ambulance.id, err: err.message });
      }
    }

    logger.info('Specific-ambulance dispatch completed', { requestId, escalationLevel, count: assignments.length });
    return { success: true, assignmentsCreated: assignments.length };
  } catch (error) {
    logger.error('Specific-ambulance dispatch error:', error.message);
    throw error;
  }
};

module.exports = {
  dispatch,
  dispatchToSpecificAmbulances,
  escalateToNextNearest,
  // Exposed for the approval-release path (requestService.acceptRequest) and tests.
  sendNotification,
  notifyTenantAdmins,
  isTenantApproved,
  escalationDelayFor,
};
