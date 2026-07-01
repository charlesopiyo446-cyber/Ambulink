/**
 * Availability floor service (AMBULINK AVAILABILITY doc §2/§3/§4/§5/§11/§13/§15).
 *
 * Central place that answers two safety questions for a tenant:
 *   • How many ambulances are dispatch-eligible right now?  (§3)
 *   • How many admins are reachable right now?               (§5)
 * and enforces the per-tenant minimum floors so a tenant can never accidentally
 * drop to zero ambulances or zero reachable admins (§16 guarantees 1 & 2).
 *
 * The floors are policy on the `tenants` row (migration 007); the Tenant System
 * Admin owns them and the Super Admin can override (§15).
 */
const db = require('../../config/database');
const redis = require('../../config/redis');
const logger = require('../../config/logger');
const wsServer = require('../../websocket/wsServer');
const { ValidationError } = require('../../utils/errorClasses');

// Mirror dispatchEngine eligibility (kept stable / DB-level for floor counting —
// transient GPS freshness & Redis locks are a *runtime* dispatch concern, not a
// floor concern, so they are deliberately NOT part of the floor count).
const FUEL_MIN = 20;

// Matches userController/dispatchEngine ADMIN_BUSY_KEY.
const ADMIN_BUSY_KEY = (userId) => `ambulink:admin:busy:${userId}`;

// Roles that may authorise a deliberate floor breach (override). Per doc §4/§5/§15:
// Tenant System Admin and Super Admin.
const OVERRIDE_ROLES = ['hospital_sysadmin', 'super_admin'];

/**
 * Fetch the tenant's floor policy with safe defaults (so a tenant predating the
 * migration, or a NULL, never disables the guard by accident).
 */
const getTenantPolicy = async (tenantId) => {
  const [t] = await db.query(
    `SELECT min_available_ambulances, min_available_admins,
            availability_policy_enabled, availability_warn_threshold
       FROM tenants WHERE id = ?`,
    [tenantId]
  );
  return {
    minAmbulances: t?.min_available_ambulances ?? 1,
    minAdmins: t?.min_available_admins ?? 1,
    enabled: t ? t.availability_policy_enabled !== 0 : true,
    warnThreshold: t?.availability_warn_threshold ?? 2,
  };
};

/**
 * Count dispatch-eligible ambulances for a tenant (doc §3, DB-level subset).
 * @param {number} tenantId
 * @param {object} opts { excludeAmbulanceId }
 */
const countEligibleAmbulances = async (tenantId, { excludeAmbulanceId } = {}) => {
  const params = [FUEL_MIN, tenantId];
  let exclude = '';
  if (excludeAmbulanceId) { exclude = ' AND a.id <> ?'; params.push(excludeAmbulanceId); }

  const [row] = await db.query(
    `SELECT COUNT(*) AS n
       FROM deployments d
       JOIN ambulances a ON d.ambulance_id = a.id
      WHERE d.status = 'active'
        AND a.status = 'available'
        AND a.is_active = 1
        AND (a.fuel_level IS NULL OR a.fuel_level >= ?)
        AND (a.insurance_expiry IS NULL OR a.insurance_expiry >= CURDATE())
        AND a.tenant_id = ?${exclude}
        AND NOT EXISTS (
          SELECT 1 FROM incident_reports ir
          WHERE ir.ambulance_id = a.id
            AND ir.severity IN ('high','critical')
            AND ir.resolution_status NOT IN ('resolved','closed')
        )`,
    params
  );
  return row?.n ?? 0;
};

/**
 * Count reachable admins for a tenant = active admins minus those flagged Busy
 * in Redis (doc §5).
 * @param {object} opts { excludeUserId }
 */
const countReachableAdmins = async (tenantId, { excludeUserId } = {}) => {
  const admins = await db.query(
    `SELECT id FROM users
      WHERE tenant_id = ? AND role IN ('hospital_admin','hospital_sysadmin') AND is_active = 1`,
    [tenantId]
  );
  let reachable = 0;
  for (const a of admins) {
    if (excludeUserId && Number(a.id) === Number(excludeUserId)) continue;
    let busy = null;
    try { busy = await redis.get(ADMIN_BUSY_KEY(a.id)); } catch (_) { /* treat unknown as reachable */ }
    if (!busy) reachable++;
  }
  return reachable;
};

/**
 * Count admins who can ACTUALLY approve a release right now = active + not Busy +
 * currently connected over a live WebSocket. This is "reality" (vs the roster count
 * above): an admin who is on the books but has the app closed cannot authorise an
 * emergency in real time. Used by the dispatch auto-release safety net.
 */
const countOnlineAdmins = async (tenantId) => {
  const admins = await db.query(
    `SELECT id FROM users
      WHERE tenant_id = ? AND role IN ('hospital_admin','hospital_sysadmin') AND is_active = 1`,
    [tenantId]
  );
  let online = 0;
  for (const a of admins) {
    let busy = null;
    try { busy = await redis.get(ADMIN_BUSY_KEY(a.id)); } catch (_) { /* unknown → treat as reachable */ }
    if (busy) continue;
    let connected = false;
    try { connected = wsServer.isUserConnected(a.id); } catch (_) { connected = false; }
    if (connected) online++;
  }
  return online;
};

/**
 * Is there at least one admin who can authorise a release in real time?
 * When FALSE, the emergency engine auto-releases (no human is reachable to approve).
 */
const hasReachableAdminOnline = async (tenantId) => {
  if (!tenantId) return false;
  return (await countOnlineAdmins(tenantId)) > 0;
};

// Traffic-light level for a (current, floor, warn) triple — doc §13.
const levelFor = (current, floor, warn) => {
  if (current < floor) return 'RED';      // below minimum floor
  if (current === floor) return 'ORANGE'; // exactly at floor
  if (current <= warn) return 'YELLOW';   // approaching
  return 'GREEN';
};

/**
 * Tenant availability snapshot (doc §11 per-tenant + §13 levels).
 */
const getTenantAvailability = async (tenantId) => {
  const policy = await getTenantPolicy(tenantId);
  const [ambulances, admins, adminsOnline] = await Promise.all([
    countEligibleAmbulances(tenantId),
    countReachableAdmins(tenantId),
    countOnlineAdmins(tenantId),
  ]);
  const ambLevel = levelFor(ambulances, policy.minAmbulances, policy.warnThreshold);
  const adminLevel = levelFor(admins, policy.minAdmins, policy.warnThreshold);
  const order = { GREEN: 0, YELLOW: 1, ORANGE: 2, RED: 3 };
  const overall = order[ambLevel] >= order[adminLevel] ? ambLevel : adminLevel;
  return {
    tenantId: Number(tenantId),
    policyEnabled: policy.enabled,
    ambulances: { available: ambulances, floor: policy.minAmbulances, level: ambLevel },
    // `available` = on-duty roster (policy floor); `online` = actually WS-connected and
    // able to approve right now. When online = 0 the emergency engine auto-releases.
    admins: { available: admins, online: adminsOnline, floor: policy.minAdmins, level: adminLevel },
    warnThreshold: policy.warnThreshold,
    level: overall,
    compliant: ambulances >= policy.minAmbulances && admins >= policy.minAdmins,
  };
};

const canOverride = (actorRole) => OVERRIDE_ROLES.includes(actorRole);

/**
 * Guard: may this ambulance be undeployed without breaching the tenant floor? (§4)
 * Throws ValidationError when blocked. Honours an authorised override.
 * @returns {object|null} override metadata when an override was used, else null.
 */
const assertUndeployAllowed = async (tenantId, ambulanceId, { force = false, actorRole } = {}) => {
  if (!tenantId) return null; // no tenant context (e.g. orphan) — nothing to protect
  const policy = await getTenantPolicy(tenantId);
  if (!policy.enabled) return null;

  // Doc §4: Remaining Eligible = Current Eligible − Selected Ambulance.
  const [current, remaining] = await Promise.all([
    countEligibleAmbulances(tenantId),
    countEligibleAmbulances(tenantId, { excludeAmbulanceId: ambulanceId }),
  ]);
  // If this unit is NOT currently eligible (on a trip / maintenance / etc.) then
  // undeploying it does not reduce available capacity — never floor-block it.
  const thisUnitContributes = current - remaining >= 1;
  if (!thisUnitContributes) return null;
  if (remaining >= policy.minAmbulances) return null; // floor still satisfied

  if (force && canOverride(actorRole)) {
    logger.warn('Availability floor OVERRIDDEN on undeploy', { tenantId, ambulanceId, actorRole, remaining, floor: policy.minAmbulances });
    return { overridden: true, resource: 'ambulances', remaining, floor: policy.minAmbulances };
  }

  throw new ValidationError(
    'You are the last ambulance required by tenant policy. Contact your administrator for release authorization.'
  );
};

/**
 * Guard: may this admin go Busy without breaching the tenant floor? (§5)
 * Throws ValidationError when blocked. Honours an authorised override.
 */
const assertBusyAllowed = async (tenantId, userId, { force = false, actorRole } = {}) => {
  if (!tenantId) return null; // super_admin / network-level user — no tenant floor
  const policy = await getTenantPolicy(tenantId);
  if (!policy.enabled) return null;

  const remaining = await countReachableAdmins(tenantId, { excludeUserId: userId });
  if (remaining >= policy.minAdmins) return null;

  if (force && canOverride(actorRole)) {
    logger.warn('Availability floor OVERRIDDEN on Busy toggle', { tenantId, userId, actorRole, remaining, floor: policy.minAdmins });
    return { overridden: true, resource: 'admins', remaining, floor: policy.minAdmins };
  }

  throw new ValidationError(
    'You are the last reachable administrator required by tenant policy.'
  );
};

module.exports = {
  getTenantPolicy,
  countEligibleAmbulances,
  countReachableAdmins,
  countOnlineAdmins,
  hasReachableAdminOnline,
  getTenantAvailability,
  assertUndeployAllowed,
  assertBusyAllowed,
  canOverride,
  levelFor,
};
