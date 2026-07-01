/**
 * Reconciler / watchdog (Change Set A, Part 6 reliability backstop).
 *
 * The approval gate adds a `pending_approval` state whose only forward driver is a
 * BullMQ admin-ack timer. If that timer is ever lost (Redis hiccup, process restart
 * before the job fired), the assignment — and the ambulance lock it holds (TTL up to
 * 2 h) — would idle. This periodic sweep is the safety net:
 *
 *   1. Any assignment stuck in 'pending_approval' or 'notified' well past its window
 *      (no live progress) is force-escalated: marked 'escalated', its ambulance lock
 *      released, and the request re-dispatched (next nearest) — or failed via the
 *      bounded zero-units fallback when nothing remains.
 *   2. Any orphaned per-ambulance Redis lock (no active assignment references it) is
 *      released so the unit returns to the dispatch pool.
 *
 * Idempotent and conservative: it only acts on rows whose request is still open and
 * uses conditional UPDATEs so it never races a legitimate accept/approve.
 */
const db = require('../config/database');
const redis = require('../config/redis');
const collisionGuard = require('../services/dispatch/collisionGuard');
const zeroUnitsFallback = require('../services/dispatch/zeroUnitsFallback');
const wsServer = require('../websocket/wsServer');
const auditService = require('../services/audit/auditService');
const logger = require('../config/logger');
const { REDIS_KEYS, ADMIN_ACK_DELAY_EMERGENCY_MS, ESCALATION_DELAY_EMERGENCY_MS } = require('../config/constants');

const SWEEP_INTERVAL_MS = 30000; // every 30 s
// A stuck threshold of 2× the relevant window: long enough that a healthy timer has
// already fired, short enough that a lost timer is recovered quickly.
const PENDING_APPROVAL_STUCK_S = Math.ceil((ADMIN_ACK_DELAY_EMERGENCY_MS * 2) / 1000); // 120 s
const NOTIFIED_STUCK_S = Math.ceil((ESCALATION_DELAY_EMERGENCY_MS * 3) / 1000);         // 180 s

// Part 6 / F5★ — Lead-Admin failover. Once an emergency has a Lead Admin, every
// other admin is an Observer (assertNotObserver) and cannot decline/change the
// dispatch. If the Lead's socket drops mid-incident those controls would stay frozen
// for the whole tenant until the request terminates. We give the Lead a short grace
// window to reconnect (a brief network blip is normal); past it, leadership is handed
// to the next connected approving admin, or — if none is online — cleared so any
// admin can act again and re-establish leadership.
const LEAD_DISCONNECT_GRACE_S = 45;
const LEAD_GONE_KEY = 'ambulink:lead_gone:'; // + requestId → unix ts first seen offline

let timer = null;
let running = false;

const sweepStuckAssignments = async () => {
  // Find emergency assignments whose timer should have fired but the row is still open.
  const stuck = await db.query(
    `SELECT da.id, da.ambulance_id, da.request_id, da.status
       FROM dispatch_assignments da
       JOIN dispatch_requests dr ON dr.id = da.request_id
      WHERE dr.request_type = 'emergency'
        AND dr.status IN ('pending','partially_accepted','pending_no_units')
        AND (
             (da.status = 'pending_approval' AND da.notified_at < (NOW() - INTERVAL ? SECOND))
          OR (da.status = 'notified'         AND da.notified_at < (NOW() - INTERVAL ? SECOND))
        )
      LIMIT 25`,
    [PENDING_APPROVAL_STUCK_S, NOTIFIED_STUCK_S]
  );

  if (!stuck.length) return 0;

  const dispatchEngine = require('../services/dispatch/dispatchEngine');
  const affectedRequests = new Set();

  for (const a of stuck) {
    // Conditionally escalate — skips if it was accepted/approved between read and now.
    const res = await db.query(
      'UPDATE dispatch_assignments SET status = "escalated" WHERE id = ? AND status IN ("pending_approval","notified")',
      [a.id]
    );
    if (!res.affectedRows) continue;
    await collisionGuard.releaseAmbulanceLock(a.ambulance_id).catch(() => {});
    affectedRequests.add(a.request_id);
    logger.warn('Reconciler released a stuck assignment', { assignmentId: a.id, status: a.status, ambulanceId: a.ambulance_id });
  }

  // Re-drive each affected request: re-select the next nearest unit (which re-gates
  // for approval as needed). dispatch() itself falls back to zeroUnitsFallback when
  // nothing is available, so the request never idles.
  for (const requestId of affectedRequests) {
    dispatchEngine.dispatch(requestId).catch(err =>
      logger.warn('Reconciler re-dispatch failed', { requestId, err: err.message })
    );
  }

  return stuck.length;
};

const sweepOrphanLocks = async () => {
  let cursor = '0';
  let released = 0;
  const pattern = `${REDIS_KEYS.AMBULANCE_LOCK}*`;
  try {
    do {
      // SCAN avoids blocking Redis (vs KEYS) on larger key spaces.
      const [next, keys] = await redis.client.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = next;
      for (const key of keys) {
        const requestId = await redis.client.get(key);
        if (!requestId) continue;
        const ambulanceId = key.slice(REDIS_KEYS.AMBULANCE_LOCK.length);
        // Is there still an active (non-terminal) assignment for this ambulance+request?
        const active = await db.query(
          `SELECT 1 FROM dispatch_assignments
            WHERE request_id = ? AND ambulance_id = ?
              AND status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting')
            LIMIT 1`,
          [requestId, ambulanceId]
        );
        if (!active.length) {
          await collisionGuard.releaseAmbulanceLock(ambulanceId).catch(() => {});
          released++;
          logger.warn('Reconciler released an orphaned ambulance lock', { ambulanceId, requestId });
        }
      }
    } while (cursor !== '0');
  } catch (err) {
    logger.warn('Reconciler orphan-lock sweep failed', { err: err.message });
  }
  return released;
};

/**
 * Defense-in-depth: close any OPEN assignment whose parent request has already reached
 * a terminal state (completed/cancelled/cancelled_admin/failed). Such an orphan should
 * never exist — cancelRequest and createAssignment now serialise on a row lock to
 * prevent the create-vs-cancel race — but other terminal paths (USSD cancel, the
 * zero-units retry → 'failed') don't release assignments, and a crash mid-transaction
 * could still strand one. An open assignment keeps its ambulance out of EVERY dispatch
 * and booking query (they all exclude units with an open assignment), so an undetected
 * orphan silently removes a working ambulance from service. This net closes the
 * assignment, releases its lock, and returns the unit to 'available' if nothing else
 * holds it. Conditional UPDATEs keep it safe against a concurrent legitimate change.
 */
const sweepTerminalOrphans = async () => {
  const orphans = await db.query(
    `SELECT da.id, da.ambulance_id, da.request_id, dr.status AS req_status
       FROM dispatch_assignments da
       JOIN dispatch_requests dr ON dr.id = da.request_id
      WHERE da.status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting')
        AND dr.status IN ('completed','cancelled','cancelled_admin','failed')
      LIMIT 50`
  );
  if (!orphans.length) return 0;

  const touchedAmbulances = new Set();
  let closed = 0;
  for (const o of orphans) {
    const res = await db.query(
      "UPDATE dispatch_assignments SET status = 'cancelled' WHERE id = ? AND status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting')",
      [o.id]
    );
    if (!res.affectedRows) continue; // a legitimate change won the race — leave it
    await collisionGuard.releaseAmbulanceLock(o.ambulance_id).catch(() => {});
    touchedAmbulances.add(o.ambulance_id);
    closed++;
    logger.warn('Reconciler closed an orphaned assignment on a terminal request', {
      assignmentId: o.id, requestId: o.request_id, reqStatus: o.req_status, ambulanceId: o.ambulance_id,
    });
  }

  // Return any ambulance left stuck non-available with no remaining open assignment.
  for (const ambId of touchedAmbulances) {
    await db.query(
      `UPDATE ambulances a SET a.status = 'available'
        WHERE a.id = ? AND a.status IN ('en_route','busy','reserved','emergency_active')
          AND NOT EXISTS (
            SELECT 1 FROM dispatch_assignments da
             WHERE da.ambulance_id = a.id
               AND da.status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting'))`,
      [ambId]
    ).catch(() => {});
  }

  return closed;
};

/**
 * F5★ — promote/relieve a disconnected Lead Admin so an incident's admin controls
 * (decline / change ambulance) never freeze on a dropped socket. Tenant-scoped
 * broadcasts (`lead_admin_assigned` / `lead_admin_cleared`) keep observer UIs in sync.
 */
const sweepDisconnectedLeads = async () => {
  const led = await db.query(
    `SELECT dr.id AS request_id, dr.lead_admin_id
       FROM dispatch_requests dr
      WHERE dr.request_type = 'emergency'
        AND dr.lead_admin_id IS NOT NULL
        AND dr.status NOT IN ('completed','cancelled','cancelled_admin','failed')
      LIMIT 50`
  );
  if (!led.length) return 0;

  const now = Math.floor(Date.now() / 1000);
  let reassigned = 0;

  for (const r of led) {
    const requestId = r.request_id;
    const leadId = r.lead_admin_id;
    const graceKey = `${LEAD_GONE_KEY}${requestId}`;

    // Lead is online → clear any pending grace marker and move on.
    if (wsServer.isUserConnected(leadId)) {
      await redis.client.del(graceKey).catch(() => {});
      continue;
    }

    // Lead is offline → start (or read) the grace window.
    const firstSeen = await redis.client.get(graceKey).catch(() => null);
    if (!firstSeen) {
      await redis.client.set(graceKey, String(now), 'EX', 600).catch(() => {});
      continue;
    }
    if (now - parseInt(firstSeen, 10) < LEAD_DISCONNECT_GRACE_S) continue; // still in grace

    // Grace expired → hand leadership to the next CONNECTED approving admin (oldest
    // approval first), else clear leadership entirely.
    const approvers = await db.query(
      `SELECT DISTINCT approved_by, MIN(approved_at) AS first_at
         FROM request_tenant_approvals
        WHERE request_id = ? AND approved_by <> ?
        GROUP BY approved_by ORDER BY first_at ASC`,
      [requestId, leadId]
    );
    const newLead = approvers.find(a => wsServer.isUserConnected(a.approved_by))?.approved_by || null;

    // Conditional update guards against racing a legitimate accept/cancel that may
    // have changed the lead between our read and now.
    const upd = await db.query(
      'UPDATE dispatch_requests SET lead_admin_id = ? WHERE id = ? AND lead_admin_id = ?',
      [newLead, requestId, leadId]
    );
    if (!upd.affectedRows) { await redis.client.del(graceKey).catch(() => {}); continue; }

    const tenants = await db.query(
      'SELECT DISTINCT tenant_id FROM request_tenant_approvals WHERE request_id = ?',
      [requestId]
    );
    const event = newLead ? 'lead_admin_assigned' : 'lead_admin_cleared';
    for (const t of tenants) {
      wsServer.pushToTenant(t.tenant_id, event, { requestId: Number(requestId), leadAdminId: newLead });
    }
    auditService.log({
      actorId: null, actorRole: 'system', action: 'LEAD_ADMIN_FAILOVER',
      entityType: 'request', entityId: requestId,
      metadata: { previousLeadId: leadId, newLeadId: newLead, reason: 'lead_disconnected' },
    }).catch(() => {});
    await redis.client.del(graceKey).catch(() => {});
    reassigned++;
    logger.warn('Reconciler reassigned a disconnected Lead Admin', { requestId, previousLeadId: leadId, newLeadId: newLead });
  }

  return reassigned;
};

const tick = async () => {
  if (running) return; // never overlap sweeps
  running = true;
  try {
    const a = await sweepStuckAssignments();
    const o = await sweepTerminalOrphans();
    const l = await sweepOrphanLocks();
    const d = await sweepDisconnectedLeads();
    if (a || o || l || d) logger.info('Reconciler sweep done', { stuckAssignments: a, terminalOrphans: o, orphanLocks: l, leadFailovers: d });
  } catch (err) {
    logger.error('Reconciler sweep error', { err: err.message });
  } finally {
    running = false;
  }
};

const start = () => {
  if (timer) return;
  timer = setInterval(tick, SWEEP_INTERVAL_MS);
  if (timer.unref) timer.unref();
  logger.info('✅ Reconciler worker started', { intervalMs: SWEEP_INTERVAL_MS });
};

const stop = () => {
  if (timer) { clearInterval(timer); timer = null; }
};

// Auto-start on require (mirrors the BullMQ workers loaded in server.js).
start();

module.exports = { start, stop, tick, sweepStuckAssignments, sweepTerminalOrphans, sweepOrphanLocks, sweepDisconnectedLeads };
