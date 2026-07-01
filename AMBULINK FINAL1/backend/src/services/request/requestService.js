const db = require('../../config/database');
const redis = require('../../config/redis');
const auditService = require('../audit/auditService');
const fareCalculator = require('../payment/fareCalculator');
const momoService = require('../payment/momoService');
const escalationManager = require('../dispatch/escalationManager');
const collisionGuard = require('../dispatch/collisionGuard');
const haversine = require('../dispatch/haversine');
const firebase = require('../../config/firebase');
const fcmService = require('../notification/fcmService');
const clientSessionService = require('../client/clientSessionService');
const logger = require('../../config/logger');
const { NotFoundError, ValidationError, AuthorizationError, ConflictError } = require('../../utils/errorClasses');
const { MAX_AMBULANCES_PER_REQUEST, REDIS_KEYS } = require('../../config/constants');
const env = require('../../config/env');
const { bookingReminderQueue } = require('../../workers/bookingReminderWorker');

// An emergency is "open" until it reaches one of these terminal states. Mirrors
// dispatchEngine.TERMINAL_REQUEST_STATUSES — the active-emergency guard keys on this
// so it self-clears the instant the prior request fails / completes / is cancelled.
const TERMINAL_EMERGENCY_STATUSES = [
  'accepted', 'in_progress', 'transporting', 'completed', 'cancelled', 'cancelled_admin', 'failed',
];

// Retry a single statement on a transient InnoDB deadlock (ER_LOCK_DEADLOCK).
// The active-emergency guard below is an INSERT…SELECT…WHERE NOT EXISTS against
// dispatch_requests — it takes next-key locks on that table WHILE inserting into
// it, so simultaneous SOS from DIFFERENT clients (a mass-casualty burst) can
// deadlock and MariaDB kills one transaction as the victim. The victim is rolled
// back COMPLETELY (nothing inserted), so re-running the same statement is safe and
// idempotent. A short, jittered, bounded retry turns those 500s into clean creates.
const queryWithDeadlockRetry = async (sql, params, attempts = 4) => {
  for (let attempt = 1; ; attempt++) {
    try {
      return await db.query(sql, params);
    } catch (err) {
      if (err.code === 'ER_LOCK_DEADLOCK' && attempt < attempts) {
        await new Promise((r) => setTimeout(r, 15 * attempt + Math.floor(Math.random() * 15)));
        continue;
      }
      throw err;
    }
  }
};

// Shared: a re-fire landed on an existing OPEN emergency for this client. Refresh the
// live request's scene GPS to the latest fix, nudge dispatch if it is parked with no
// units, map the idempotency key, and return the SAME request (deduplicated).
const dedupToExistingEmergency = async (existing, ctx) => {
  const { clientId, scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded, idemRedisKey } = ctx;
  await db.query(
    'UPDATE dispatch_requests SET scene_lat = ?, scene_lng = ?, scene_accuracy_m = ?, accuracy_degraded = ?, updated_at = NOW() WHERE id = ?',
    [scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded, existing.id]
  );
  // A re-tap on a parked request acts as an immediate retry nudge rather than waiting
  // for the next 60 s zero-units cycle. Lazy require avoids a circular import.
  if (existing.status === 'pending_no_units') {
    try { require('../dispatch/dispatchEngine').dispatch(existing.id).catch(() => {}); } catch (_) {}
  }
  if (idemRedisKey) { try { await redis.client.set(idemRedisKey, String(existing.id), 'EX', 86400); } catch (_) {} }
  logger.info('Duplicate emergency suppressed (active-emergency guard)', { clientId, requestId: existing.id, status: existing.status });
  return { id: existing.id, status: existing.status, deduplicated: true };
};

// Per-client create lock. Serialises concurrent creates for the SAME client so the hot
// path can use a PLAIN INSERT (no INSERT…SELECT…WHERE NOT EXISTS range/gap locks) — the
// gap locking is exactly what made the old guard deadlock-thrash (ER_LOCK_DEADLOCK) at
// high write concurrency. DIFFERENT clients use different keys → zero contention between
// them, so concurrent creation scales to the DB's raw insert rate. Briefly WAITS for a
// same-client holder (a double-tap) instead of racing it. acquired=false means Redis is
// down OR a holder outlived the wait → the caller falls back to the DB-atomic guard,
// which enforces one-per-client correctly even without Redis.
const acquireEmergencyCreateLock = async (clientId, maxWaitMs = 2000) => {
  const key = `ambulink:emergency:create:${clientId}`;
  const deadline = Date.now() + maxWaitMs;
  for (;;) {
    let res;
    try { res = await redis.client.set(key, '1', 'NX', 'EX', 10); }
    catch (_) { return { acquired: false, key }; }
    if (res === 'OK') return { acquired: true, key };
    if (Date.now() >= deadline) return { acquired: false, key };
    await new Promise((r) => setTimeout(r, 25 + Math.floor(Math.random() * 25)));
  }
};

const createEmergencyRequest = async (data) => {
  let { clientId, scene_lat, scene_lng, scene_accuracy_m, emergency_type, ambulances_needed, notes, accuracy_degraded, idempotencyKey } = data;

  // Idempotency guard (double-dispatch prevention). The client offline queue can
  // re-POST a request whose server-side create succeeded but whose RESPONSE was
  // lost on a flaky network. Each queued item carries a stable queueId; we record
  // it in Redis keyed to the created requestId so a replay returns the SAME request
  // instead of creating a second emergency (which would dispatch a second ambulance).
  const idemRedisKey = idempotencyKey ? `idem:emergency:${clientId}:${idempotencyKey}` : null;
  if (idemRedisKey) {
    try {
      const existing = await redis.get(idemRedisKey);
      if (existing) {
        logger.info('Duplicate emergency suppressed (idempotency replay)', { clientId, idempotencyKey, requestId: existing });
        return { id: parseInt(existing, 10), status: 'pending', deduplicated: true };
      }
    } catch (_) { /* Redis miss → fall through and create normally */ }
  }

  // If client app did not supply GPS coordinates, fall back to last known GPS from their active session.
  if (!scene_lat || !scene_lng) {
    const clientGps = await clientSessionService.getClientLocation(clientId);
    if (clientGps) {
      scene_lat = clientGps.lat;
      scene_lng = clientGps.lng;
      scene_accuracy_m = clientGps.accuracy_m;
      accuracy_degraded = clientGps.age_s > 60;
    } else {
      throw new ValidationError('Location not available. Please enable GPS and try again.');
    }
  }

  const needed = Math.min(Math.max(parseInt(ambulances_needed) || 1, 1), MAX_AMBULANCES_PER_REQUEST);

  const [clientUser] = await db.query('SELECT sos_suspended_until, false_alarm_count FROM users WHERE id = ?', [clientId]);
  if (clientUser?.sos_suspended_until && new Date(clientUser.sos_suspended_until) > new Date()) {
    const until = new Date(clientUser.sos_suspended_until).toLocaleString();
    throw new AuthorizationError(`SOS suspended until ${until} due to false alarms`);
  }

  // ── One-open-emergency-per-client enforcement ────────────────────────────────
  // A client who waits and re-taps SOS must NOT spawn a second parallel incident
  // (double dispatch + duplicate admin work). It self-clears the moment the prior
  // request goes terminal (failed/completed/cancelled).
  //
  // FAST PATH: hold a per-client Redis lock, then SELECT + (if none) a PLAIN INSERT.
  // A plain INSERT takes no gap/next-key range locks, so concurrent DIFFERENT-client
  // creates never deadlock — removing the ER_LOCK_DEADLOCK thrash the old
  // INSERT…SELECT…WHERE NOT EXISTS guard hit at high write concurrency (which capped
  // safe creation at ~dozens/node). This raises per-node creation to the DB's raw
  // insert rate.
  // FALLBACK (lock not granted — Redis down, or a same-client holder outlived the
  // 2 s wait): the atomic INSERT…SELECT…WHERE NOT EXISTS guard (deadlock-retry), which
  // enforces one-per-client correctly even without Redis.
  const ctx = { clientId, scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded, idemRedisKey };
  let insertId = null;
  const lock = await acquireEmergencyCreateLock(clientId);
  if (lock.acquired) {
    try {
      const [existing] = await db.query(
        `SELECT id, status FROM dispatch_requests
         WHERE client_id = ? AND request_type = 'emergency' AND status NOT IN (?)
         ORDER BY id DESC LIMIT 1`,
        [clientId, TERMINAL_EMERGENCY_STATUSES]
      );
      if (existing) return await dedupToExistingEmergency(existing, ctx);
      const ins = await db.query(
        `INSERT INTO dispatch_requests (
          client_id, request_type, emergency_type, ambulances_needed,
          scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded,
          notes, status, created_at
        ) VALUES (?, 'emergency', ?, ?, ?, ?, ?, ?, ?, 'pending', NOW())`,
        [clientId, emergency_type, needed, scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded, notes]
      );
      insertId = ins.insertId;
    } finally {
      await redis.del(lock.key).catch(() => {});
    }
  } else {
    const result = await queryWithDeadlockRetry(
      `INSERT INTO dispatch_requests (
        client_id, request_type, emergency_type, ambulances_needed,
        scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded,
        notes, status, created_at
      )
      SELECT ?, 'emergency', ?, ?, ?, ?, ?, ?, ?, 'pending', NOW()
      FROM DUAL
      WHERE NOT EXISTS (
        SELECT 1 FROM dispatch_requests
        WHERE client_id = ? AND request_type = 'emergency' AND status NOT IN (?)
      )`,
      [clientId, emergency_type, needed, scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded, notes,
       clientId, TERMINAL_EMERGENCY_STATUSES]
    );
    if (result.affectedRows === 0) {
      const [existing] = await db.query(
        `SELECT id, status FROM dispatch_requests
         WHERE client_id = ? AND request_type = 'emergency' AND status NOT IN (?)
         ORDER BY id DESC LIMIT 1`,
        [clientId, TERMINAL_EMERGENCY_STATUSES]
      );
      if (existing) return await dedupToExistingEmergency(existing, ctx);
      // Rare race: the open row went terminal between the INSERT and this re-SELECT.
      const retry = await db.query(
        `INSERT INTO dispatch_requests (
          client_id, request_type, emergency_type, ambulances_needed,
          scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded,
          notes, status, created_at
        ) VALUES (?, 'emergency', ?, ?, ?, ?, ?, ?, ?, 'pending', NOW())`,
        [clientId, emergency_type, needed, scene_lat, scene_lng, scene_accuracy_m, accuracy_degraded, notes]
      );
      insertId = retry.insertId;
    } else {
      insertId = result.insertId;
    }
  }

  // Record the idempotency key → requestId mapping (24 h TTL) so an offline-queue
  // replay of this same request is recognised and de-duplicated.
  if (idemRedisKey) {
    try { await redis.client.set(idemRedisKey, String(insertId), 'EX', 86400); } catch (_) {}
  }

  await auditService.log({
    actorId: clientId,
    actorRole: 'client',
    action: 'SOS_SUBMITTED',
    entityType: 'request',
    entityId: insertId,
    metadata: { scene_lat, scene_lng, emergency_type, ambulances_needed: needed },
  });

  return { id: insertId, status: 'pending' };
};

const createNonEmergencyRequest = async (data) => {
  const {
    clientId, scene_lat, scene_lng, destination_lat, destination_lng, destination_address,
    pickup_at, notes, payment_method, contact_phone,
    preferred_tenant_id, preferred_plate_number, agreed_amount_ugx, ambulances_needed,
    idempotencyKey,
  } = data;
  const needed = Math.min(Math.max(parseInt(ambulances_needed) || 1, 1), 3);

  // Change D1: idempotency — a double-tapped/retried booking returns the SAME
  // request instead of creating a duplicate (mirrors the emergency guard).
  const idemRedisKey = idempotencyKey ? `idem:booking:${clientId}:${idempotencyKey}` : null;
  if (idemRedisKey) {
    try {
      const existing = await redis.get(idemRedisKey);
      if (existing) {
        logger.info('Duplicate booking suppressed (idempotency replay)', { clientId, idempotencyKey, requestId: existing });
        return { id: parseInt(existing, 10), status: 'pending', deduplicated: true };
      }
    } catch (_) { /* Redis miss → create normally */ }
  }

  // Resolve the tenant that would serve this booking, to determine its billing policy.
  const [clientUser] = await db.query('SELECT phone, tenant_id FROM users WHERE id = ?', [clientId]);
  const effectiveTenantId = preferred_tenant_id || clientUser?.tenant_id || null;

  // Change Set B: BACKEND is authoritative on billing. If the serving tenant's
  // policy is 'free' (or government), the booking carries no payment regardless of
  // any client-sent payment_method — no fare, no MoMo hold.
  let tenantIsFree = false;
  if (effectiveTenantId) {
    const [policyRow] = await db.query('SELECT type, service_billing_policy FROM tenants WHERE id = ?', [effectiveTenantId]);
    tenantIsFree = !!policyRow && (policyRow.service_billing_policy === 'free' || policyRow.type === 'government');
  }

  // Change Set C: location optional. Distance is only computable when both scene
  // and destination are present; otherwise fall back to a default for the estimate.
  const haveScene = scene_lat != null && scene_lng != null;
  const haveDest = destination_lat != null && destination_lng != null;
  const distance = (haveScene && haveDest)
    ? calculateDistance(scene_lat, scene_lng, destination_lat, destination_lng)
    : 10;

  const fare = tenantIsFree
    ? { fare_ugx: 0, free: true }
    : await fareCalculator.calculateFare(effectiveTenantId, distance, 0, 0);

  // For free tenants force payment off; otherwise honour the client's choice.
  const effectivePaymentMethod = tenantIsFree ? 'none' : (payment_method || 'cash');
  // Use client-agreed amount if provided, otherwise use fare estimate (0 when free).
  const effectiveFare = tenantIsFree ? 0 : (agreed_amount_ugx ?? fare.fare_ugx);

  // Normalise pickup_at: clients send ISO-8601 (e.g. "2026-06-21T08:14:51.282Z"),
  // which MySQL's DATETIME column rejects as a raw string (ER_TRUNCATED_WRONG_VALUE).
  // Convert to a JS Date so mysql2 serialises it to a valid DATETIME.
  let pickupAt = null;
  if (pickup_at) {
    const d = new Date(pickup_at);
    if (!isNaN(d.getTime())) pickupAt = d;
  }

  const result = await db.query(
    `INSERT INTO dispatch_requests (
      client_id, request_type, ambulances_needed, scene_lat, scene_lng,
      destination_lat, destination_lng, destination_address, pickup_at, notes,
      preferred_tenant_id, preferred_plate_number,
      fare_estimate_ugx, agreed_amount_ugx, payment_status, status, created_at
    ) VALUES (?, 'non_emergency', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'none', 'pending', NOW())`,
    [
      clientId, needed, haveScene ? scene_lat : null, haveScene ? scene_lng : null,
      destination_lat ?? null, destination_lng ?? null,
      destination_address ?? null, pickupAt, notes ?? null,
      preferred_tenant_id ?? null, preferred_plate_number ?? null,
      tenantIsFree ? 0 : fare.fare_ugx, tenantIsFree ? 0 : (agreed_amount_ugx ?? null),
    ]
  );

  const requestId = result.insertId;

  if (idemRedisKey) {
    try { await redis.client.set(idemRedisKey, String(requestId), 'EX', 86400); } catch (_) {}
  }

  // Only place a MoMo hold for PAID tenants when the client chose momo.
  if (!tenantIsFree && effectivePaymentMethod === 'momo') {
    // Change D3: prefer an explicit callback number, else the client's stored phone.
    const payerPhone = contact_phone || clientUser?.phone;
    const tenantForPayment = effectiveTenantId;
    const holdResult = await momoService.holdFunds(payerPhone, effectiveFare, requestId, clientId, tenantForPayment);
    await db.query(
      'UPDATE dispatch_requests SET payment_hold_id = ?, payment_status = "hold" WHERE id = ?',
      [holdResult.holdId, requestId]
    );
  }

  // Schedule 1-hour-before reminder if pickup time is provided and in the future
  if (pickupAt) {
    const pickupMs = pickupAt.getTime();
    const reminderMs = pickupMs - 60 * 60 * 1000; // 1 hour before
    const delayMs = reminderMs - Date.now();
    if (delayMs > 60000) { // Only schedule if > 1 minute away
      await bookingReminderQueue.add('booking-reminder', { requestId }, {
        delay: delayMs,
        attempts: 1,
        removeOnComplete: true,
        removeOnFail: true, // F8: never let a failed reminder job linger in the queue
        jobId: `reminder-${requestId}`,
      }).catch(err => logger.warn('Could not schedule booking reminder', { requestId, err: err.message }));
    }
  }

  // Fetch tenant name for response
  let tenantName = null;
  if (effectiveTenantId) {
    const [tenant] = await db.query('SELECT name FROM tenants WHERE id = ?', [effectiveTenantId]);
    tenantName = tenant ? tenant.name : null;
  }

  await auditService.log({
    actorId: clientId,
    actorRole: 'client',
    action: 'BOOKING_CREATED',
    entityType: 'request',
    entityId: requestId,
    metadata: {
      fare: tenantIsFree ? 0 : fare.fare_ugx,
      agreed_amount: tenantIsFree ? 0 : agreed_amount_ugx,
      payment_method: effectivePaymentMethod,
      free: tenantIsFree,
      preferred_tenant_id,
      preferred_plate_number,
    },
  });

  return {
    id: requestId, status: 'pending',
    fare_ugx: tenantIsFree ? 0 : fare.fare_ugx,
    agreed_amount_ugx: tenantIsFree ? 0 : (agreed_amount_ugx ?? null),
    payment_method: effectivePaymentMethod,
    free: tenantIsFree,
    payment_status: 'none',
    tenantName,
  };
};

const getRequestById = async (requestId, userId, userRole, tenantId) => {
  // dispatcher creates requests on behalf of callers under its own user id, so it
  // scopes to its own requests exactly like a client (mirrors the web /my-requests view).
  if (userRole === 'client' || userRole === 'dispatcher') {
    const [request] = await db.readQuery(
      `SELECT r.*, u.full_name as client_name, u.phone as client_phone,
              (SELECT COUNT(*) FROM feedback_ratings fr WHERE fr.request_id = r.id AND fr.client_id = r.client_id) > 0 AS has_feedback
       FROM dispatch_requests r
       JOIN users u ON r.client_id = u.id
       WHERE r.id = ? AND r.client_id = ?`,
      [requestId, userId]
    );
    if (!request) throw new NotFoundError('Request not found');
    // Include accepted/active assignments so client can track multiple ambulances
    const assignments = await db.readQuery(
      `SELECT da.id, da.ambulance_id, da.driver_id, da.status,
              da.road_duration_s, da.road_dist_km, da.haversine_dist_km,
              a.plate_number, u.full_name as driver_name, u.phone as driver_phone
       FROM dispatch_assignments da
       JOIN ambulances a ON da.ambulance_id = a.id
       LEFT JOIN users u ON da.driver_id = u.id
       WHERE da.request_id = ? AND da.status IN ('accepted','en_route','on_scene','on_board')`,
      [requestId]
    );
    return { ...request, assignments };
  }

  if (tenantId) {
    // Same scoping as listRequests: a tenant operator can open a request their tenant is
    // involved in (assignment exists) OR an UNASSIGNED non-emergency booking routed to the
    // tenant (client's home tenant / preferred_tenant_id) — otherwise an admin could SEE a
    // pending booking in the list but get a 404 opening its details (and the assign view).
    const [request] = await db.readQuery(
      `SELECT DISTINCT r.*, u.full_name as client_name, u.phone as client_phone
       FROM dispatch_requests r
       JOIN users u ON r.client_id = u.id
       LEFT JOIN dispatch_assignments da ON da.request_id = r.id AND da.tenant_id = ?
       WHERE r.id = ?
         AND (da.id IS NOT NULL OR (r.request_type = 'non_emergency' AND (u.tenant_id = ? OR r.preferred_tenant_id = ?)))`,
      [tenantId, requestId, tenantId, tenantId]
    );
    if (!request) throw new NotFoundError('Request not found');

    const assignments = await db.readQuery(
      `SELECT da.*, a.plate_number, a.model, u.full_name as driver_name, u.phone as driver_phone
       FROM dispatch_assignments da
       JOIN ambulances a ON da.ambulance_id = a.id
       LEFT JOIN users u ON da.driver_id = u.id
       WHERE da.request_id = ? AND da.tenant_id = ?`,
      [requestId, tenantId]
    );
    return { ...request, assignments };
  }

  // Super admin: full cross-tenant view
  const [request] = await db.readQuery(
    `SELECT r.*, u.full_name as client_name, u.phone as client_phone
     FROM dispatch_requests r
     JOIN users u ON r.client_id = u.id
     WHERE r.id = ?`,
    [requestId]
  );
  if (!request) throw new NotFoundError('Request not found');

  const assignments = await db.readQuery(
    `SELECT da.*, a.plate_number, t.name as tenant_name, u.full_name as driver_name, u.phone as driver_phone
     FROM dispatch_assignments da
     JOIN ambulances a ON da.ambulance_id = a.id
     JOIN tenants t ON da.tenant_id = t.id
     LEFT JOIN users u ON da.driver_id = u.id
     WHERE da.request_id = ?`,
    [requestId]
  );
  return { ...request, assignments };
};

const listRequests = async (filters) => {
  const { userId, userRole, tenantId, status, page, limit, startDate, endDate, requestType } = filters;
  const offset = (page - 1) * limit;

  let fromClause = 'FROM dispatch_requests r JOIN users u ON r.client_id = u.id';
  let whereClause = 'WHERE 1=1';
  const params = [];

  if (userRole === 'client' || userRole === 'dispatcher') {
    whereClause += ' AND r.client_id = ?';
    params.push(userId);
  } else if (tenantId) {
    // A tenant operator sees requests their tenant is involved in: either an assignment
    // exists for the tenant (emergencies + already-assigned bookings), OR it is an
    // UNASSIGNED non-emergency booking routed to this tenant — by the client's home tenant
    // or an explicit preferred_tenant_id — so admins/fleet can DISCOVER pending bookings and
    // assign them. (Previously an INNER JOIN on dispatch_assignments hid every unassigned
    // booking, so the Scheduled-Bookings queue was always empty.)
    fromClause += ' LEFT JOIN dispatch_assignments da ON da.request_id = r.id AND da.tenant_id = ?';
    params.push(tenantId);
    whereClause += " AND (da.id IS NOT NULL OR (r.request_type = 'non_emergency' AND (u.tenant_id = ? OR r.preferred_tenant_id = ?)))";
    params.push(tenantId, tenantId);
  }

  if (requestType) {
    whereClause += ' AND r.request_type = ?';
    params.push(requestType);
  }
  if (status) {
    whereClause += ' AND r.status = ?';
    params.push(status);
  }
  if (startDate) {
    whereClause += ' AND r.created_at >= ?';
    params.push(startDate);
  }
  if (endDate) {
    whereClause += ' AND r.created_at <= ?';
    params.push(endDate);
  }

  const dataParams = [...params, limit, offset];
  const requests = await db.readQuery(
    `SELECT DISTINCT r.*, u.full_name as client_name, r.ambulances_needed, r.slots_filled,
            (SELECT COUNT(*) FROM feedback_ratings fr WHERE fr.request_id = r.id AND fr.client_id = r.client_id) > 0 AS has_feedback
     ${fromClause} ${whereClause} ORDER BY r.created_at DESC LIMIT ? OFFSET ?`,
    dataParams
  );
  const [{ total }] = await db.readQuery(
    `SELECT COUNT(DISTINCT r.id) as total ${fromClause} ${whereClause}`,
    params
  );

  return { requests, total, page, limit };
};

/**
 * Tenant admin accepts an assignment for their tenant.
 * Uses SELECT FOR UPDATE to prevent simultaneous double-acceptance of the same slot.
 * When all slots (ambulances_needed) are filled, supersedes remaining notified assignments
 * and cancels their escalation jobs.
 */
/**
 * Change Set A — APPROVE AMBULANCE RELEASE (workflow Phase 3). A tenant admin
 * approves the release of their pending_approval unit(s); first approval per
 * (request, tenant) wins, the approver becomes Lead Admin, and the unit is released
 * to its driver (promoted to 'notified' + driver alert + driver-acceptance timer).
 */
const approveRelease = async (request, adminId, adminTenantId) => {
  const dispatchEngine = require('../dispatch/dispatchEngine');
  const requestId = request.id;

  const pending = await db.query(
    adminTenantId
      ? 'SELECT * FROM dispatch_assignments WHERE request_id = ? AND tenant_id = ? AND status = "pending_approval"'
      : 'SELECT * FROM dispatch_assignments WHERE request_id = ? AND status = "pending_approval"',
    adminTenantId ? [requestId, adminTenantId] : [requestId]
  );
  if (!pending.length) throw new NotFoundError('No ambulance awaiting your approval on this request');
  const tenantId = pending[0].tenant_id;

  // First-wins: only one admin's approval per (request, tenant) is recorded.
  const ins = await db.query(
    'INSERT IGNORE INTO request_tenant_approvals (request_id, tenant_id, approved_by) VALUES (?, ?, ?)',
    [requestId, tenantId, adminId]
  );
  if (!ins.affectedRows) {
    const e = new ConflictError('Incident already approved by another admin.');
    e.code = 'ALREADY_APPROVED';
    throw e;
  }

  // Lead Admin = first approver overall (only the first write sticks).
  await db.query(
    'UPDATE dispatch_requests SET lead_admin_id = ? WHERE id = ? AND lead_admin_id IS NULL',
    [adminId, requestId]
  );
  const [reqNow] = await db.query('SELECT lead_admin_id FROM dispatch_requests WHERE id = ?', [requestId]);
  const leadAdminId = reqNow?.lead_admin_id ?? adminId;

  // Release every pending_approval unit of this tenant to its driver.
  const released = [];
  for (const a of pending) {
    const upd = await db.query(
      'UPDATE dispatch_assignments SET status = "notified", admin_id = ?, notified_at = NOW() WHERE id = ? AND status = "pending_approval"',
      [adminId, a.id]
    );
    if (!upd.affectedRows) continue; // raced — already handled
    if (a.bullmq_job_id) escalationManager.cancelEscalation(a.bullmq_job_id).catch(() => {});

    // DECIMAL columns come back as strings from MySQL — coerce to numbers so
    // sendNotification's .toFixed() calls don't crash.
    const candidate = {
      ambulanceId: a.ambulance_id, tenantId,
      haversine_dist_km: a.haversine_dist_km != null ? parseFloat(a.haversine_dist_km) : 0,
      road_dist_km: a.road_dist_km != null ? parseFloat(a.road_dist_km) : null,
      road_duration_s: a.road_duration_s != null ? parseInt(a.road_duration_s, 10) : null,
    };
    await dispatchEngine.sendNotification(candidate, request, a.id);

    const jobId = await escalationManager.scheduleEscalation(
      requestId, a.id, a.escalation_level || 1, null, dispatchEngine.escalationDelayFor(request), 'driver_ack'
    );
    await db.query('UPDATE dispatch_assignments SET bullmq_job_id = ? WHERE id = ?', [jobId, a.id]);
    released.push(a.id);
  }

  // UC-C18 Step 1: tell the client a hospital approved; driver confirmation next.
  fcmService.sendPushNotification(request.client_id, {
    notification: { title: 'Ambulance Approved', body: 'A hospital approved an ambulance for you. Awaiting driver confirmation.' },
    data: { requestId: String(requestId), action: 'ambulance_approved', status: 'pending', confirmationStep: '1' },
  }).catch(() => {});

  await auditService.log({
    actorId: adminId, actorRole: 'hospital_admin', action: 'AMBULANCE_RELEASE_APPROVED',
    entityType: 'request', entityId: requestId, metadata: { tenantId, released, leadAdminId },
  });

  logger.info('Ambulance release approved', { requestId, tenantId, adminId, released });
  return { mode: 'approved', requestId, tenantId, leadAdminId, released, isLead: leadAdminId === adminId };
};

const acceptRequest = async (requestId, adminId, adminTenantId, ambulanceId, driverId) => {
  // Request must be in an acceptable state (pending OR partially accepted for multi-unit)
  const [request] = await db.query(
    'SELECT * FROM dispatch_requests WHERE id = ? AND status IN ("pending", "partially_accepted")',
    [requestId]
  );
  if (!request) throw new NotFoundError('Request not found or all slots already filled');

  // Change Set A: under the approval gate, an emergency admin "accept" means
  // APPROVE AMBULANCE RELEASE. If this tenant has a pending_approval unit, run the
  // approval path. Otherwise fall through to the legacy dual-confirmation accept
  // (covers the case where this tenant's unit was already released/notified —
  // preserves the admin-then-driver dual-confirm behaviour).
  if (env.features.emergencyApprovalGate && request.request_type === 'emergency') {
    const pendingForTenant = await db.query(
      adminTenantId
        ? 'SELECT 1 FROM dispatch_assignments WHERE request_id = ? AND tenant_id = ? AND status = "pending_approval" LIMIT 1'
        : 'SELECT 1 FROM dispatch_assignments WHERE request_id = ? AND status = "pending_approval" LIMIT 1',
      adminTenantId ? [requestId, adminTenantId] : [requestId]
    );
    if (pendingForTenant.length) {
      return approveRelease(request, adminId, adminTenantId);
    }
  }

  // Find this tenant's notified assignment
  const assignmentQuery = adminTenantId
    ? 'SELECT * FROM dispatch_assignments WHERE request_id = ? AND tenant_id = ? AND status = "notified" LIMIT 1'
    : 'SELECT * FROM dispatch_assignments WHERE request_id = ? AND status = "notified" LIMIT 1';
  const assignmentParams = adminTenantId ? [requestId, adminTenantId] : [requestId];

  const [assignment] = await db.query(assignmentQuery, assignmentParams);
  if (!assignment) throw new NotFoundError('No pending assignment found for your tenant');

  const finalAmbulanceId = ambulanceId || assignment.ambulance_id;
  const finalDriverId = driverId || assignment.driver_id;

  let allFilled = false;
  let newStatus = 'partially_accepted';
  let supersededAssignments = [];

  await db.transaction(async (conn) => {
    // Lock the request row to prevent simultaneous acceptance of the same slot by different tenant admins
    // conn.query returns [rows, fields]; use [[reqRow]] to get first row
    const [[reqRow]] = await conn.query(
      'SELECT slots_filled, ambulances_needed FROM dispatch_requests WHERE id = ? FOR UPDATE',
      [requestId]
    );

    const newSlotsFilled = reqRow.slots_filled + 1;
    allFilled = newSlotsFilled >= reqRow.ambulances_needed;
    newStatus = allFilled ? 'accepted' : 'partially_accepted';

    await conn.query(
      'UPDATE dispatch_assignments SET status = "accepted", accepted_at = NOW(), admin_id = ? WHERE id = ?',
      [adminId, assignment.id]
    );

    await conn.query(
      'UPDATE dispatch_requests SET status = ?, slots_filled = ?, preferred_tenant_id = ? WHERE id = ?',
      [newStatus, newSlotsFilled, assignment.tenant_id, requestId]
    );

    await conn.query('UPDATE ambulances SET status = "en_route" WHERE id = ?', [finalAmbulanceId]);

    // When fully booked: supersede all remaining notified assignments from other tenants
    if (allFilled) {
      const [rows] = await conn.query(
        'SELECT id, ambulance_id, bullmq_job_id FROM dispatch_assignments WHERE request_id = ? AND status = "notified"',
        [requestId]
      );
      supersededAssignments = rows;
      if (supersededAssignments.length > 0) {
        await conn.query(
          "UPDATE dispatch_assignments SET status = 'superseded' WHERE request_id = ? AND status = 'notified'",
          [requestId]
        );
      }
    }
  });

  // Post-transaction: cancel escalation jobs and release ambulance locks for superseded assignments
  for (const rem of supersededAssignments) {
    if (rem.bullmq_job_id) escalationManager.cancelEscalation(rem.bullmq_job_id).catch(() => {});
    collisionGuard.releaseAmbulanceLock(rem.ambulance_id).catch(() => {});
  }
  if (allFilled) collisionGuard.releaseLock(requestId).catch(() => {});

  // Cancel this assignment's own escalation job
  if (assignment.bullmq_job_id) {
    await escalationManager.cancelEscalation(assignment.bullmq_job_id);
  }

  // Firebase RTDB is only a SECONDARY realtime mirror (WebSocket is primary), so these
  // best-effort writes must NOT block (or, on a credential/outage, hang) the accept
  // response — fire-and-forget like dispatchEngine/locationService do.
  firebase.updateRequestStatus(requestId, {
    status: newStatus,
    acceptedAt: Date.now(),
    updatedAt: Date.now(),
    slotsNeeded: request.ambulances_needed,
  }).catch(err => logger.warn('Firebase mirror (request status) failed', { requestId, err: err.message }));
  firebase.updateAmbulancePosition(finalAmbulanceId, { status: 'EN_ROUTE', requestId })
    .catch(err => logger.warn('Firebase mirror (ambulance position) failed', { ambulanceId: finalAmbulanceId, err: err.message }));

  // UC-C18 — Step 1: Notify client that the hospital admin has confirmed the dispatch.
  // The driver has NOT yet accepted; a second notification (UC-C19) fires when they do.
  fcmService.sendPushNotification(request.client_id, {
    notification: {
      title: 'Request Confirmed by Hospital',
      body: allFilled
        ? 'Your request has been confirmed by the hospital. All ambulances dispatched. Awaiting driver confirmation.'
        : 'Your request has been confirmed by the hospital. An ambulance is being dispatched. Awaiting driver confirmation.',
    },
    data: {
      requestId: requestId.toString(),
      action: 'admin_confirmed',
      status: newStatus,
      confirmationStep: '1',
    },
  }).catch(err => logger.warn('FCM client accept notify failed', { clientId: request.client_id, err: err.message }));

  // For non-emergency (scheduled) bookings, notify the driver of their assignment
  if (request.request_type === 'non_emergency' && finalDriverId) {
    const pickupAt = request.pickup_at ? new Date(request.pickup_at).toLocaleString() : 'Scheduled';
    fcmService.sendPushNotification(finalDriverId, {
      notification: {
        title: 'Scheduled Booking Assigned',
        body: `You have a scheduled patient transport pickup at ${pickupAt}`,
      },
      data: {
        requestId: requestId.toString(),
        ambulanceId: finalAmbulanceId.toString(),
        action: 'scheduled_booking',
        requestType: 'non_emergency',
        sceneLat: request.scene_lat.toString(),
        sceneLng: request.scene_lng.toString(),
        scheduledTime: request.pickup_at ? new Date(request.pickup_at).toISOString() : '',
        destinationAddress: request.destination_address || '',
      },
    }).catch(err => logger.warn('FCM scheduled booking driver notify failed', { driverId: finalDriverId, err: err.message }));
  }

  await auditService.log({
    actorId: adminId,
    actorRole: 'hospital_admin',
    action: 'REQUEST_ACCEPTED',
    entityType: 'assignment',
    entityId: assignment.id,
    metadata: { requestId, ambulanceId: finalAmbulanceId, allSlotsNowFilled: allFilled },
  });

  return { requestId, assignmentId: assignment.id, status: newStatus, allSlotsNowFilled: allFilled };
};

/**
 * Tenant admin declines their assignment.
 * Releases the ambulance lock so the unit can be assigned elsewhere.
 */
/**
 * Change Set A (Phase 4) — Observer lockout. Once a Lead Admin exists for an
 * incident, other admins are Observers: they may monitor but NOT change the
 * ambulance or cancel/decline the dispatch. No-op when the gate is off (no Lead).
 */
const assertNotObserver = async (requestId, adminId) => {
  const [r] = await db.query('SELECT lead_admin_id FROM dispatch_requests WHERE id = ?', [requestId]);
  if (r && r.lead_admin_id && Number(r.lead_admin_id) !== Number(adminId)) {
    throw new AuthorizationError('This incident is led by another admin — observers can monitor only.');
  }
};

const declineRequest = async (requestId, adminId, adminTenantId, reason) => {
  await assertNotObserver(requestId, adminId);
  // Gate-aware: under the approval gate the admin's actionable unit is in
  // 'pending_approval' (not yet released to a driver); the legacy / gate-off path uses
  // 'notified'. Match either so Decline works in both modes (previously it only matched
  // 'notified', so a gate decline 404'd and did nothing).
  const assignmentQuery = adminTenantId
    ? "SELECT * FROM dispatch_assignments WHERE request_id = ? AND tenant_id = ? AND status IN ('pending_approval','notified') ORDER BY id DESC LIMIT 1"
    : "SELECT * FROM dispatch_assignments WHERE request_id = ? AND status IN ('pending_approval','notified') ORDER BY id DESC LIMIT 1";
  const assignmentParams = adminTenantId ? [requestId, adminTenantId] : [requestId];

  const [assignment] = await db.query(assignmentQuery, assignmentParams);
  if (!assignment) throw new NotFoundError('No pending assignment found for your tenant');

  // Mark declined (conditional so we never clobber a concurrent accept/approve).
  const upd = await db.query(
    "UPDATE dispatch_assignments SET status = 'declined', declined_at = NOW(), admin_id = ?, decline_reason = ? WHERE id = ? AND status IN ('pending_approval','notified')",
    [adminId, reason, assignment.id]
  );
  if (!upd.affectedRows) throw new NotFoundError('No pending assignment found for your tenant');

  // Cancel this unit's pending escalation timer so it can't double-fire after we
  // escalate manually below.
  if (assignment.bullmq_job_id) escalationManager.cancelEscalation(assignment.bullmq_job_id).catch(() => {});
  // Release the ambulance lock so the unit is free for other requests / re-selection.
  await collisionGuard.releaseAmbulanceLock(assignment.ambulance_id).catch(() => {});

  await auditService.log({
    actorId: adminId,
    actorRole: 'hospital_admin',
    action: 'REQUEST_DECLINED',
    entityType: 'assignment',
    entityId: assignment.id,
    metadata: { requestId, reason, instantEscalate: true },
  });

  // INSTANT escalation — do NOT wait out the 60 s timer. Re-offer to the next-nearest
  // unit using the SAME shared logic the timeout uses (tenant-first; same-tenant
  // next-nearest goes straight to its driver with no re-approval; a different tenant
  // gets a fresh APPROVE RELEASE; tenants with no reachable admin are skipped). The
  // declined unit is excluded from re-selection (it now has a terminal assignment row).
  const dispatchEngine = require('../dispatch/dispatchEngine');
  dispatchEngine.escalateToNextNearest(requestId, assignment.escalation_level || 1)
    .catch(err => logger.warn('Decline instant-escalation failed', { requestId, err: err.message }));
};

/**
 * Driver updates their trip status.
 * For multi-unit requests, the request is only marked 'completed' when
 * ALL accepted assignments are complete — earlier units returning mid-trip
 * just set themselves back to available without closing the request.
 */
const updateDriverStatus = async (requestId, driverId, status, notes, vehicleIssues) => {
  // Only an ACCEPTED / in-trip assignment may drive trip status. A 'notified',
  // 'pending_approval' or (reassigned) 'escalated' assignment must NOT be advanced —
  // otherwise a driver who never confirmed, or whose unit was already reassigned to
  // another driver, could resurrect a stale assignment out of band and corrupt the
  // request state. The legitimate flow always reaches 'accepted' first (driver-accept
  // or admin dual-confirm) before any trip-status update.
  const [assignment] = await db.query(
    "SELECT * FROM dispatch_assignments WHERE request_id = ? AND driver_id = ? AND status IN ('accepted', 'en_route', 'on_scene', 'transporting')",
    [requestId, driverId]
  );

  if (!assignment) throw new NotFoundError('Assignment not found');

  const statusMap = {
    en_route:  { assignmentStatus: 'en_route',     field: 'en_route_at',      requestStatus: 'in_progress' },
    on_scene:  { assignmentStatus: 'on_scene',      field: 'scene_arrived_at', requestStatus: 'in_progress' },
    on_board:  { assignmentStatus: 'transporting',  field: 'on_board_at',      requestStatus: 'transporting' },
    completed: { assignmentStatus: 'completed',     field: 'completed_at',     requestStatus: 'completed' },
  };

  const statusConfig = statusMap[status];
  if (!statusConfig) throw new ValidationError('Invalid status');

  let responseTimeS = null;
  let requestFullyComplete = false;

  await db.transaction(async (conn) => {
    let updateQuery = 'UPDATE dispatch_assignments SET status = ?';
    const params = [statusConfig.assignmentStatus];

    if (statusConfig.field) updateQuery += `, ${statusConfig.field} = NOW()`;
    if (status === 'completed') updateQuery += ', actual_duration_s = TIMESTAMPDIFF(SECOND, notified_at, NOW())';
    if (vehicleIssues) updateQuery += ', vehicle_failure = 1';
    updateQuery += ' WHERE id = ?';
    params.push(assignment.id);

    await conn.query(updateQuery, params);

    if (status === 'completed') {
      // Mark this ambulance available immediately (regardless of other units)
      await conn.query('UPDATE ambulances SET status = "available" WHERE id = ?', [assignment.ambulance_id]);

      // Check if ALL other accepted assignments for this request are also done
      const [[{ active_count }]] = await conn.query(
        `SELECT COUNT(*) as active_count
         FROM dispatch_assignments
         WHERE request_id = ? AND id != ?
           AND status NOT IN ('completed', 'declined', 'cancelled', 'superseded', 'escalated', 'failed')`,
        [requestId, assignment.id]
      );

      requestFullyComplete = active_count === 0;

      if (requestFullyComplete) {
        await conn.query(
          `UPDATE dispatch_requests SET status = 'completed', delivery_at = NOW(),
            response_time_s = TIMESTAMPDIFF(SECOND, created_at,
              (SELECT MIN(accepted_at) FROM dispatch_assignments WHERE request_id = ?))
           WHERE id = ?`,
          [requestId, requestId]
        );
        const [[row]] = await conn.query('SELECT response_time_s FROM dispatch_requests WHERE id = ?', [requestId]);
        responseTimeS = row ? row.response_time_s : null;
      }
      // else: request stays 'transporting' — other units still active
    } else {
      await conn.query(
        'UPDATE dispatch_requests SET status = ? WHERE id = ?',
        [statusConfig.requestStatus, requestId]
      );
    }
  });

  if (requestFullyComplete) {
    await collisionGuard.releaseLock(requestId).catch(() => {});
    await collisionGuard.releaseAmbulanceLock(assignment.ambulance_id).catch(() => {});

    // F5: a COMPLETED emergency must leave no stale approval cache / Lead Admin
    // behind, exactly like cancelRequest does. Without this, request_tenant_approvals
    // rows + lead_admin_id accumulate on every finished trip (table growth + orphaned
    // Lead). No-op for non-emergency (no rows). Tenant-scoped popup-close broadcast.
    try {
      const approvedTenants = await db.query('SELECT tenant_id FROM request_tenant_approvals WHERE request_id = ?', [requestId]);
      if (approvedTenants.length) {
        await db.query('DELETE FROM request_tenant_approvals WHERE request_id = ?', [requestId]);
        await db.query('UPDATE dispatch_requests SET lead_admin_id = NULL WHERE id = ?', [requestId]);
        const wsServer = require('../../websocket/wsServer');
        for (const t of approvedTenants) {
          wsServer.pushToTenant(t.tenant_id, 'approval_closed', { requestId: Number(requestId), tenantId: t.tenant_id, completed: true });
        }
      }
    } catch (err) {
      logger.warn('Completion approval cleanup failed', { requestId, err: err.message });
    }

    if (responseTimeS !== null && responseTimeS > 600) {
      await db.query(
        `INSERT INTO sla_violations (request_id, tenant_id, violation_type, response_time_s, severity)
         VALUES (?, ?, 'RESPONSE_TIME_EXCEEDED', ?, 'HIGH')`,
        [requestId, assignment.tenant_id, responseTimeS]
      );
      await auditService.log({
        actorId: null,
        actorRole: 'system',
        action: 'SLA_VIOLATION',
        entityType: 'request',
        entityId: requestId,
        metadata: { response_time_s: responseTimeS },
        ipAddress: null,
      });
    }

    firebase.updateAmbulancePosition(assignment.ambulance_id, { status: 'AVAILABLE', requestId: null })
      .catch(err => logger.warn('Firebase mirror (ambulance position) failed', { ambulanceId: assignment.ambulance_id, err: err.message }));
  }

  // Best-effort secondary mirror — never block the trip-status response on it.
  firebase.updateRequestStatus(requestId, {
    status: requestFullyComplete ? 'completed' : statusConfig.requestStatus,
    updatedAt: Date.now(),
  }).catch(err => logger.warn('Firebase mirror (request status) failed', { requestId, err: err.message }));

  await auditService.log({
    actorId: driverId,
    actorRole: 'driver',
    action: 'DRIVER_STATUS_UPDATE',
    entityType: 'assignment',
    entityId: assignment.id,
    metadata: { requestId, status, notes, requestFullyComplete },
  });

  return { requestId, status: requestFullyComplete ? 'completed' : statusConfig.requestStatus };
};

/**
 * Cancel a request and release all ambulance locks + escalation jobs.
 */
const cancelRequest = async (requestId, userId, userRole, reason) => {
  const [request] = await db.query('SELECT * FROM dispatch_requests WHERE id = ?', [requestId]);
  if (!request) throw new NotFoundError('Request not found');

  if (userRole === 'client' && request.client_id !== userId) {
    throw new AuthorizationError('Not authorized to cancel this request');
  }

  if (['completed', 'cancelled', 'cancelled_admin'].includes(request.status)) {
    throw new ValidationError('Request already completed or cancelled');
  }

  // Revised workflow §F2 — cancellation rules: a client may cancel only up to
  // AT_SCENE. Once the patient is on board (request 'transporting'), "cancel"
  // becomes "contact dispatcher" — a patient already aboard is never silently
  // abandoned. (Admin/staff retain the ability to stand the unit down.)
  // The mobile and web tracking screens already hide the Cancel button in this
  // state; this guard closes the same loophole at the API layer.
  if (userRole === 'client' && request.status === 'transporting') {
    throw new ValidationError(
      'A patient is already on board — this request can no longer be cancelled. Please call the dispatcher: 0800-123-456'
    );
  }

  let newStatus;
  let activeAssignments = [];
  await db.transaction(async (conn) => {
    // Lock the request row FIRST. A fire-and-forget dispatch() (or escalation) may be
    // mid-flight creating an assignment for this request; createAssignment locks the
    // same row before its INSERT, so this serialises the two. We then collect the
    // assignments INSIDE the lock — guaranteeing we see any unit that won the race and
    // cancel it (otherwise it would be left open on a cancelled request, permanently
    // locking the ambulance out of dispatch). Collecting before the transaction, as the
    // code previously did, missed exactly that racing INSERT.
    await conn.query('SELECT id FROM dispatch_requests WHERE id = ? FOR UPDATE', [requestId]);
    const [rows] = await conn.query(
      "SELECT ambulance_id, bullmq_job_id FROM dispatch_assignments WHERE request_id = ? AND status NOT IN ('completed', 'declined', 'superseded')",
      [requestId]
    );
    activeAssignments = rows;

    newStatus = userRole === 'client' ? 'cancelled' : 'cancelled_admin';
    await conn.query('UPDATE dispatch_requests SET status = ? WHERE id = ?', [newStatus, requestId]);
    await conn.query(
      "UPDATE dispatch_assignments SET status = 'cancelled' WHERE request_id = ? AND status NOT IN ('completed', 'declined', 'superseded')",
      [requestId]
    );
    // Free the dispatched ambulance(s): a unit that was already moving on this
    // request (en_route/busy/etc.) must return to 'available' so it remains
    // dispatch-eligible. Without this, a cancelled request leaves the ambulance
    // stuck and silently excluded from all future dispatch ("no units available").
    const ambIds = activeAssignments.map(a => a.ambulance_id).filter(Boolean);
    if (ambIds.length) {
      await conn.query(
        `UPDATE ambulances SET status = 'available'
         WHERE id IN (${ambIds.map(() => '?').join(',')})
           AND status IN ('en_route', 'busy', 'reserved', 'emergency_active')`,
        ambIds
      );
    }
  });

  // Release all ambulance locks and cancel escalation jobs
  for (const a of activeAssignments) {
    collisionGuard.releaseAmbulanceLock(a.ambulance_id).catch(() => {});
    if (a.bullmq_job_id) escalationManager.cancelEscalation(a.bullmq_job_id).catch(() => {});
  }
  collisionGuard.releaseLock(requestId).catch(() => {});

  // Change Set A (D5/F5): clear the per-incident approval cache + Lead Admin so a
  // cancelled emergency leaves no stale approval, and tell admins their popups can
  // close. Tenant-scoped broadcast to each tenant that had been involved.
  try {
    const approvedTenants = await db.query('SELECT tenant_id FROM request_tenant_approvals WHERE request_id = ?', [requestId]);
    await db.query('DELETE FROM request_tenant_approvals WHERE request_id = ?', [requestId]);
    await db.query('UPDATE dispatch_requests SET lead_admin_id = NULL WHERE id = ?', [requestId]);
    const wsServer = require('../../websocket/wsServer');
    for (const t of approvedTenants) {
      wsServer.pushToTenant(t.tenant_id, 'approval_closed', { requestId: Number(requestId), tenantId: t.tenant_id, cancelled: true });
    }
  } catch (err) {
    logger.warn('Approval-cache cleanup on cancel failed', { requestId, err: err.message });
  }

  if (request.payment_hold_id) {
    await momoService.refundFunds(request.payment_hold_id, requestId, reason);
  }

  // Send FCM push to client when admin cancels their request
  if (newStatus === 'cancelled_admin') {
    fcmService.sendPushNotification(request.client_id, {
      notification: {
        title: 'Request Cancelled',
        body: 'Your ambulance request has been cancelled by the dispatch team. Please call emergency services if still needed.',
      },
      data: {
        requestId: requestId.toString(),
        action: 'request_cancelled',
        critical: 'false',
      },
    }).catch(err => logger.warn('FCM cancel notify failed', { err: err.message }));
  }

  await auditService.log({
    actorId: userId,
    actorRole: userRole,
    action: 'REQUEST_CANCELLED',
    entityType: 'request',
    entityId: requestId,
    metadata: { reason },
  });
};

/**
 * Fleet manager or admin manually dispatches a specific ambulance from their fleet
 * to a request that is pending, partially accepted, or pending_no_units.
 * Bypasses the ranking algorithm but still respects ambulance locks.
 */
// ── NON-EMERGENCY (scheduled) BOOKING ASSIGNMENT ─────────────────────────────
// Normal bookings do NOT use the emergency nearest-ambulance search. The admin/fleet
// manually picks a roadworthy, free unit. These helpers are used ONLY by the booking
// flow and never touch the emergency dispatch/escalation paths.

/**
 * Ambulances a tenant can assign to a scheduled booking. Roadworthy + free only:
 * excludes maintenance/under-repair, units with an OPEN high/critical incident (long
 * breakdown), expired insurance, and units already committed to another request.
 * Live GPS is NOT required (a scheduled pickup may be hours away).
 */
const getAssignableForBooking = async (tenantId) => {
  if (!tenantId) return [];
  return await db.query(
    `SELECT a.id, a.plate_number, a.model, a.ambulance_type, a.capacity, a.fuel_level,
            a.current_driver_id, d.driver_id AS deployed_driver_id,
            u.full_name AS driver_name, u.phone AS driver_phone
       FROM ambulances a
       LEFT JOIN deployments d ON d.ambulance_id = a.id AND d.status = 'active'
       LEFT JOIN users u ON u.id = COALESCE(d.driver_id, a.current_driver_id)
      WHERE a.tenant_id = ? AND a.is_active = 1
        AND a.status = 'available'
        AND (a.insurance_expiry IS NULL OR a.insurance_expiry >= CURDATE())
        AND NOT EXISTS (
          SELECT 1 FROM incident_reports ir
          WHERE ir.ambulance_id = a.id AND ir.severity IN ('high','critical')
            AND ir.resolution_status NOT IN ('resolved','closed'))
        AND a.id NOT IN (
          SELECT ambulance_id FROM dispatch_assignments
          WHERE status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting'))
      ORDER BY a.plate_number`,
    [tenantId]
  );
};

/**
 * Price quote for a booking on a specific ambulance. Per-km from the tenant's rate_card
 * (admins set it), scaled by an OPTIONAL quality/class multiplier
 * (rate_card.class_multipliers keyed by ambulance_type — vehicle quality used for
 * bargaining). Free/government tenants → 0. Payment stays OPTIONAL: this is only an
 * estimate the parties may negotiate into agreed_amount.
 */
const quoteBookingFare = async (tenantId, ambulanceId, distanceKm) => {
  if (!tenantId) return { fareUgx: 0, free: true, perKm: 0, classMultiplier: 1 };
  const [tenant] = await db.query('SELECT rate_card, type, service_billing_policy FROM tenants WHERE id = ?', [tenantId]);
  if (!tenant || tenant.service_billing_policy === 'free' || tenant.type === 'government') {
    return { fareUgx: 0, free: true, perKm: 0, classMultiplier: 1 };
  }
  let card = { base_fare: 50000, per_km: 2000, class_multipliers: {} };
  try { if (tenant.rate_card) card = { ...card, ...JSON.parse(tenant.rate_card) }; } catch (_) { /* default card */ }
  let ambType = null;
  if (ambulanceId) {
    const [a] = await db.query('SELECT ambulance_type FROM ambulances WHERE id = ?', [ambulanceId]);
    ambType = a?.ambulance_type;
  }
  const mult = (ambType && card.class_multipliers && card.class_multipliers[ambType]) || 1;
  const km = Number(distanceKm) || 0;
  const fareUgx = Math.round(((card.base_fare || 0) + km * (card.per_km || 0)) * mult);
  return { fareUgx, free: false, perKm: card.per_km || 0, baseFare: card.base_fare || 0, classMultiplier: mult, ambulanceType: ambType, distanceKm: km };
};

/**
 * Assign a roadworthy ambulance to a scheduled booking. Manual choice — NO
 * nearest-search and NO emergency-style escalation timer. Creates a notified assignment
 * and tells the driver it is a scheduled pickup; the driver accepts via the normal flow.
 * Returns assignment info + the client to notify (controller fans out the WS update).
 */
const assignBooking = async (requestId, ambulanceId, { adminId, adminRole, adminTenantId, agreedAmountUgx } = {}) => {
  const [request] = await db.query(
    "SELECT * FROM dispatch_requests WHERE id = ? AND request_type = 'non_emergency' AND status IN ('pending','partially_accepted')",
    [requestId]
  );
  if (!request) throw new NotFoundError('Booking not found or not assignable');

  const ownerTenantId = adminTenantId || request.preferred_tenant_id;
  const eligible = await getAssignableForBooking(ownerTenantId);
  const amb = eligible.find((a) => Number(a.id) === Number(ambulanceId));
  if (!amb) throw new ValidationError('Ambulance is not assignable (maintenance, open incident, or already committed)');

  const driverId = amb.deployed_driver_id || amb.current_driver_id || null;
  const locked = await collisionGuard.lockAmbulance(ambulanceId, requestId);
  if (!locked) throw new ValidationError('Ambulance was just committed to another request');

  try {
    const [tenantRow] = await db.query('SELECT tenant_id FROM ambulances WHERE id = ?', [ambulanceId]);
    const result = await db.query(
      `INSERT INTO dispatch_assignments (request_id, ambulance_id, driver_id, tenant_id, status, notified_at, escalation_level)
       VALUES (?, ?, ?, ?, 'notified', NOW(), 0)`,
      [requestId, ambulanceId, driverId, tenantRow?.tenant_id ?? ownerTenantId]
    );
    if (agreedAmountUgx != null) {
      await db.query('UPDATE dispatch_requests SET agreed_amount_ugx = ? WHERE id = ?', [agreedAmountUgx, requestId]);
    }
    // Deliberately NO escalation job — scheduled bookings are not time-critical.
    if (driverId) {
      const pickupAt = request.pickup_at ? new Date(request.pickup_at).toLocaleString() : 'the scheduled time';
      fcmService.sendPushNotification(driverId, {
        notification: { title: 'Scheduled Booking Assigned', body: `Patient transport pickup at ${pickupAt}.` },
        data: {
          requestId: String(requestId), ambulanceId: String(ambulanceId), assignmentId: String(result.insertId),
          action: 'scheduled_booking', requestType: 'non_emergency',
          sceneLat: request.scene_lat != null ? String(request.scene_lat) : '',
          sceneLng: request.scene_lng != null ? String(request.scene_lng) : '',
          destinationAddress: request.destination_address || '',
          scheduledTime: request.pickup_at ? new Date(request.pickup_at).toISOString() : '',
        },
      }).catch((err) => logger.warn('FCM booking assign notify failed', { driverId, err: err.message }));
    }
    await auditService.log({
      actorId: adminId, actorRole: adminRole, action: 'BOOKING_ASSIGNED',
      entityType: 'assignment', entityId: result.insertId, metadata: { requestId, ambulanceId, agreedAmountUgx },
    });
    logger.info('Booking assigned', { requestId, ambulanceId, driverId, adminId });
    return { assignmentId: result.insertId, ambulanceId, driverId, plateNumber: amb.plate_number, driverName: amb.driver_name, clientId: request.client_id };
  } catch (err) {
    await collisionGuard.releaseAmbulanceLock(ambulanceId).catch(() => {});
    throw err;
  }
};

const forceDispatch = async (requestId, adminId, adminRole, adminTenantId, ambulanceId, notes) => {

  const [request] = await db.query(
    "SELECT * FROM dispatch_requests WHERE id = ? AND status IN ('pending', 'partially_accepted', 'pending_no_units')",
    [requestId]
  );
  if (!request) throw new NotFoundError('Request is not available for dispatch');

  // Observer lockout (Phase 4): a non-lead admin cannot change the ambulance.
  await assertNotObserver(requestId, adminId);

  // Verify ambulance belongs to admin's tenant and is deployed
  const ambulanceQuery = adminTenantId
    ? "SELECT a.*, d.driver_id as deployed_driver_id FROM ambulances a JOIN deployments d ON d.ambulance_id = a.id AND d.status = 'active' WHERE a.id = ? AND a.tenant_id = ? AND a.status = 'available' AND a.is_active = 1"
    : "SELECT a.*, d.driver_id as deployed_driver_id FROM ambulances a JOIN deployments d ON d.ambulance_id = a.id AND d.status = 'active' WHERE a.id = ? AND a.status = 'available' AND a.is_active = 1";
  const ambulanceParams = adminTenantId ? [ambulanceId, adminTenantId] : [ambulanceId];

  const [ambulance] = await db.query(ambulanceQuery, ambulanceParams);
  if (!ambulance) throw new ValidationError('Ambulance not available, not deployed, or not in your fleet');

  // Atomically lock the ambulance
  const locked = await collisionGuard.lockAmbulance(ambulanceId, requestId);
  if (!locked) throw new ValidationError('Ambulance is currently dispatched to another request');

  try {
    const driverId = ambulance.deployed_driver_id || ambulance.current_driver_id;

    const result = await db.query(
      `INSERT INTO dispatch_assignments
       (request_id, ambulance_id, driver_id, tenant_id, status, notified_at, escalation_level)
       VALUES (?, ?, ?, ?, 'notified', NOW(), 0)`,
      [requestId, ambulanceId, driverId, ambulance.tenant_id]
    );

    // Get GPS for distance estimate
    let haversine_dist_km = null;
    try {
      const gps = await redis.hgetall(`${REDIS_KEYS.AMBULANCE_GPS}${ambulanceId}`);
      if (gps && gps.lat && gps.lng) {
        haversine_dist_km = haversine.calculateDistance(
          request.scene_lat, request.scene_lng,
          parseFloat(gps.lat), parseFloat(gps.lng)
        );
        await db.query('UPDATE dispatch_assignments SET haversine_dist_km = ? WHERE id = ?', [haversine_dist_km, result.insertId]);
      }
    } catch (_) {}

    // Notify driver (fire-and-forget — push failure must not block dispatch)
    if (driverId) {
      fcmService.sendPushNotification(driverId, {
        notification: {
          title: 'Manual Dispatch',
          body: `You have been manually assigned to an emergency${haversine_dist_km ? ` — ${haversine_dist_km.toFixed(1)} km away` : ''}`,
        },
        data: {
          requestId: requestId.toString(),
          ambulanceId: ambulanceId.toString(),
          assignmentId: result.insertId.toString(),
          action: 'dispatch_request',
          sceneLat: request.scene_lat.toString(),
          sceneLng: request.scene_lng.toString(),
        },
      }).catch(err => logger.warn('FCM notification failed for force-dispatch', { driverId, err: err.message }));
    }

    // Schedule escalation in case driver doesn't respond
    const jobId = await escalationManager.scheduleEscalation(requestId, result.insertId, 1);
    await db.query('UPDATE dispatch_assignments SET bullmq_job_id = ? WHERE id = ?', [jobId, result.insertId]);

    await auditService.log({
      actorId: adminId,
      actorRole: adminRole,
      action: 'FORCE_DISPATCH',
      entityType: 'assignment',
      entityId: result.insertId,
      metadata: { requestId, ambulanceId, notes },
    });

    logger.info('Force dispatch completed', { requestId, ambulanceId, adminId });
    return { assignmentId: result.insertId, ambulanceId, driverId };
  } catch (err) {
    await collisionGuard.releaseAmbulanceLock(ambulanceId).catch(() => {});
    throw err;
  }
};

/**
 * Returns requests that still need ambulances — for fleet manager coordination panel.
 * Shows pending, partially_accepted, and pending_no_units requests with slots remaining.
 */
/**
 * Set the DESTINATION HOSPITAL for an in-progress emergency. Either a known receiving
 * hospital (hospitalTenantId → its stored coords) or a custom map-picked point. Only
 * the driver on the active assignment may set it. Persists destination on the request
 * so every tracking map can draw the ambulance→hospital route + ETA. Returns the data
 * the controller fans out to the client + owning tenant.
 */
const setDestination = async (requestId, driverId, { hospitalTenantId, destinationLat, destinationLng, destinationAddress } = {}) => {
  const [asg] = await db.query(
    `SELECT id, tenant_id FROM dispatch_assignments
      WHERE request_id = ? AND driver_id = ?
        AND status IN ('accepted','en_route','on_scene','transporting')
      ORDER BY id DESC LIMIT 1`,
    [requestId, driverId]
  );
  if (!asg) { const e = new Error('No active assignment for this driver on this request'); e.statusCode = 404; throw e; }

  let lat = destinationLat, lng = destinationLng, address = destinationAddress || null, hospitalName = null;
  if (hospitalTenantId) {
    const [h] = await db.query(
      'SELECT name, hospital_lat, hospital_lng FROM tenants WHERE id = ? AND is_receiving_hospital = 1',
      [hospitalTenantId]
    );
    if (!h || h.hospital_lat == null) { const e = new Error('Hospital not found or has no location'); e.statusCode = 400; throw e; }
    lat = Number(h.hospital_lat); lng = Number(h.hospital_lng); address = address || h.name; hospitalName = h.name;
  }
  if (lat == null || lng == null) { const e = new Error('Destination location required'); e.statusCode = 400; throw e; }

  await db.query(
    'UPDATE dispatch_requests SET destination_lat = ?, destination_lng = ?, destination_address = ? WHERE id = ?',
    [lat, lng, address, requestId]
  );
  const [r] = await db.query('SELECT client_id FROM dispatch_requests WHERE id = ?', [requestId]);
  return {
    requestId: Number(requestId), clientId: r?.client_id ?? null, tenantId: asg.tenant_id,
    hospitalTenantId: hospitalTenantId ?? null, hospitalName,
    destinationLat: Number(lat), destinationLng: Number(lng), destinationAddress: address,
  };
};

/**
 * The admin APPROVAL QUEUE for a tenant: every emergency currently awaiting an
 * APPROVE AMBULANCE RELEASE decision by this tenant's admins, ordered oldest-first
 * (oldest = closest to the 60 s escalation deadline = most urgent). Drives the
 * prioritized approval queue so one admin can clear several pending releases inside
 * the window instead of juggling stacked full-screen alerts. Every admin of the
 * tenant sees the SAME queue; the first to approve any item clears it for all
 * (existing `approval_closed` fan-out) — no admin is ever removed from a request.
 */
const getPendingApprovals = async (tenantId) => {
  if (!tenantId) return [];
  return await db.readQuery(
    `SELECT da.request_id            AS requestId,
            da.id                    AS assignmentId,
            da.ambulance_id          AS ambulanceId,
            a.plate_number           AS plateNumber,
            a.model                  AS model,
            da.haversine_dist_km     AS haversineDistKm,
            da.road_dist_km          AS roadDistKm,
            da.road_duration_s       AS roadDurationS,
            da.notified_at           AS notifiedAt,
            TIMESTAMPDIFF(SECOND, da.notified_at, NOW()) AS waitedSeconds,
            r.emergency_type         AS emergencyType,
            r.scene_lat              AS sceneLat,
            r.scene_lng              AS sceneLng,
            r.notes                  AS notes,
            r.client_id              AS clientId,
            u.full_name              AS clientName
       FROM dispatch_assignments da
       JOIN dispatch_requests r ON r.id = da.request_id
       JOIN ambulances a        ON a.id = da.ambulance_id
       LEFT JOIN users u        ON u.id = r.client_id
      WHERE da.status = 'pending_approval'
        AND da.tenant_id = ?
        AND r.status IN ('pending','pending_no_units','partially_accepted')
      ORDER BY da.notified_at ASC
      LIMIT 50`,
    [tenantId]
  );
};

const getPendingCoordination = async (tenantId) => {
  // Two separate queries to avoid dynamic SQL injection surface
  if (tenantId) {
    return await db.readQuery(
      `SELECT r.*,
              (r.ambulances_needed - r.slots_filled) as slots_remaining,
              (SELECT COUNT(*) FROM dispatch_assignments da
               WHERE da.request_id = r.id AND da.status = 'notified' AND da.tenant_id = ?) as my_pending_assignments,
              u.full_name as client_name, u.phone as client_phone
       FROM dispatch_requests r
       JOIN users u ON r.client_id = u.id
       WHERE r.status IN ('pending', 'partially_accepted', 'pending_no_units')
         AND (r.ambulances_needed - r.slots_filled) > 0
       ORDER BY r.created_at ASC
       LIMIT 100`,
      [tenantId]
    );
  }

  // Super admin — all tenants, no filtering
  return await db.readQuery(
    `SELECT r.*,
            (r.ambulances_needed - r.slots_filled) as slots_remaining,
            0 as my_pending_assignments,
            u.full_name as client_name, u.phone as client_phone
     FROM dispatch_requests r
     JOIN users u ON r.client_id = u.id
     WHERE r.status IN ('pending', 'partially_accepted', 'pending_no_units')
       AND (r.ambulances_needed - r.slots_filled) > 0
     ORDER BY r.created_at ASC
     LIMIT 100`,
    []
  );
};

const getRequestHistory = async (requestId, userId, userRole, tenantId) => {
  if (userRole === 'client') {
    const [req] = await db.readQuery(
      'SELECT id FROM dispatch_requests WHERE id = ? AND client_id = ?',
      [requestId, userId]
    );
    if (!req) throw new NotFoundError('Request not found');
  } else if (tenantId) {
    const [assignment] = await db.readQuery(
      'SELECT id FROM dispatch_assignments WHERE request_id = ? AND tenant_id = ? LIMIT 1',
      [requestId, tenantId]
    );
    if (!assignment) throw new NotFoundError('Request not found');
  }

  return await db.readQuery(
    `SELECT action, actor_role, metadata, created_at
     FROM audit_log
     WHERE entity_type = 'request' AND entity_id = ?
     ORDER BY created_at ASC`,
    [requestId]
  );
};

function calculateDistance(lat1, lng1, lat2, lng2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

module.exports = {
  createEmergencyRequest,
  createNonEmergencyRequest,
  getRequestById,
  listRequests,
  acceptRequest,
  declineRequest,
  updateDriverStatus,
  cancelRequest,
  forceDispatch,
  getPendingCoordination,
  getPendingApprovals,
  setDestination,
  getAssignableForBooking,
  quoteBookingFare,
  assignBooking,
  getRequestHistory,
};
