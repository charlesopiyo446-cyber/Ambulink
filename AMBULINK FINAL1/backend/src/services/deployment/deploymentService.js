const db = require('../../config/database');
const redis = require('../../config/redis');
const firebase = require('../../config/firebase');
const fcmService = require('../notification/fcmService');
const auditService = require('../audit/auditService');
const wsServer = require('../../websocket/wsServer');
const availabilityService = require('../availability/availabilityService');
const logger = require('../../config/logger');
const { NotFoundError, ValidationError, AuthorizationError } = require('../../utils/errorClasses');
const { REDIS_KEYS, REDIS_TTL, GPS_INTERVALS } = require('../../config/constants');

/**
 * Deploy a driver to an ambulance.
 * The driver's mobile device becomes the ambulance tracker from this point.
 * GPS data from the device will be sent every 5 minutes.
 */
const deploy = async ({ driverId, ambulanceId, tenantId, deployedBy, deploymentSource, deviceInfo, notes }) => {
  // Verify driver belongs to the tenant
  const [driver] = await db.query(
    'SELECT id, role, tenant_id, full_name FROM users WHERE id = ? AND is_active = 1 AND is_verified = 1',
    [driverId]
  );
  if (!driver) throw new NotFoundError('Driver not found or account inactive');
  if (driver.role !== 'driver') throw new ValidationError('User is not a driver');
  if (driver.tenant_id !== tenantId) throw new AuthorizationError('Driver does not belong to this tenant');

  // Verify ambulance belongs to tenant and is not already deployed
  const [ambulance] = await db.query(
    'SELECT id, tenant_id, status FROM ambulances WHERE id = ? AND is_active = 1',
    [ambulanceId]
  );
  if (!ambulance) throw new NotFoundError('Ambulance not found');
  if (ambulance.tenant_id !== tenantId) throw new AuthorizationError('Ambulance does not belong to this tenant');
  if (ambulance.status === 'maintenance') throw new ValidationError('Ambulance is under maintenance');

  // Enforce one active deployment per driver
  const [existingDriverDeployment] = await db.query(
    'SELECT id FROM deployments WHERE driver_id = ? AND status = "active"',
    [driverId]
  );
  if (existingDriverDeployment) {
    throw new ValidationError('Driver already has an active deployment. Undeploy first.');
  }

  // Enforce one active deployment per ambulance
  const [existingAmbulanceDeployment] = await db.query(
    'SELECT id FROM deployments WHERE ambulance_id = ? AND status = "active"',
    [ambulanceId]
  );
  if (existingAmbulanceDeployment) {
    throw new ValidationError('Ambulance is already deployed by another driver. Undeploy first.');
  }

  const result = await db.transaction(async (conn) => {
    // Create deployment record
    const [dep] = await conn.query(
      `INSERT INTO deployments
        (driver_id, ambulance_id, tenant_id, deployed_by, deployment_source, device_id, device_model, device_os, status, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
      [
        driverId, ambulanceId, tenantId, deployedBy, deploymentSource,
        deviceInfo?.deviceId || null, deviceInfo?.deviceModel || null, deviceInfo?.deviceOs || null,
        notes || null,
      ]
    );

    // Assign driver to ambulance and set status to available
    await conn.query(
      'UPDATE ambulances SET current_driver_id = ?, status = "available" WHERE id = ?',
      [driverId, ambulanceId]
    );

    // Availability rule: an ambulance is held out of emergency dispatch by an open
    // high/critical incident "until resolved OR redeployed". A (re)deployment returns the
    // vehicle to service (the driver is asserting it's usable), so clear those open
    // dispatch-blocking incidents now. Marked 'resolved' (not deleted) so the incident
    // history is preserved and the fleet map's red incident marker clears. Low/medium
    // incidents (which never blocked dispatch) are left open for fleet-manager review.
    await conn.query(
      `UPDATE incident_reports
          SET resolution_status = 'resolved', resolved_at = NOW(), resolved_by = ?,
              resolution_notes = TRIM(CONCAT(COALESCE(resolution_notes, ''), ' [auto-resolved on redeploy]'))
        WHERE ambulance_id = ?
          AND severity IN ('high','critical')
          AND resolution_status NOT IN ('resolved','closed')`,
      [deployedBy, ambulanceId]
    );

    return dep.insertId;
  });

  // Fetch ambulance plate/model so the mobile app can display them without a second API call
  const [amb] = await db.query(
    'SELECT plate_number, model FROM ambulances WHERE id = ?',
    [ambulanceId]
  );

  // Cache active deployment in Redis for fast dispatch lookups
  await redis.client.setex(
    `${REDIS_KEYS.ACTIVE_DEPLOYMENT}${driverId}`,
    REDIS_TTL.DEPLOYMENT,
    JSON.stringify({ deploymentId: result, ambulanceId, tenantId })
  );

  // Seed Firebase with ambulance identity so fleet maps can identify tenant/driver without DB
  firebase.updateAmbulancePosition(ambulanceId, {
    ambulance_id: ambulanceId,
    driver_id: driverId,
    tenant_id: tenantId,
    status: 'available',
  }).catch(err => logger.warn('Firebase deploy seed failed', { err: err.message }));

  // Broadcast availability change so fleet map updates in real-time
  wsServer.broadcast('driver_status_changed', {
    driverId,
    ambulanceId,
    status: 'available',
    ts: Math.floor(Date.now() / 1000),
  });

  await auditService.log({
    actorId: deployedBy,
    actorRole: deploymentSource === 'self' ? 'driver' : 'fleet_manager',
    action: 'DRIVER_DEPLOYED',
    entityType: 'deployment',
    entityId: result,
    metadata: { driverId, ambulanceId, tenantId, deploymentSource },
  });

  logger.info('Driver deployed', { deploymentId: result, driverId, ambulanceId, tenantId });

  return {
    deploymentId: result,
    driverId,
    ambulanceId,
    tenantId,
    plateNumber: amb?.plate_number || null,
    model: amb?.model || null,
    deployedAt: new Date().toISOString(),
    gpsIntervalMs: 300000, // 5 minutes — sent to client so app knows what interval to use
  };
};

/**
 * Undeploy a driver.
 * Stops the mobile device from being treated as the ambulance tracker.
 */
const undeploy = async ({ deploymentId, undeployedBy, undeployedByRole, force = false }) => {
  const [deployment] = await db.query(
    'SELECT * FROM deployments WHERE id = ? AND status = "active"',
    [deploymentId]
  );
  if (!deployment) throw new NotFoundError('Active deployment not found');

  // AVAILABILITY §4 — minimum-ambulance floor. Block an undeploy that would drop
  // the tenant below its policy floor; a Tenant System Admin / Super Admin may
  // override with force (audit-logged inside the guard + below).
  const override = await availabilityService.assertUndeployAllowed(
    deployment.tenant_id, deployment.ambulance_id, { force, actorRole: undeployedByRole }
  );

  await db.transaction(async (conn) => {
    await conn.query(
      'UPDATE deployments SET status = "inactive", undeployed_at = NOW(), undeployed_by = ? WHERE id = ?',
      [undeployedBy, deploymentId]
    );

    // Set ambulance offline and clear driver assignment
    await conn.query(
      'UPDATE ambulances SET status = "offline", current_driver_id = NULL WHERE id = ?',
      [deployment.ambulance_id]
    );
  });

  // Remove Redis cache
  await redis.del(`${REDIS_KEYS.ACTIVE_DEPLOYMENT}${deployment.driver_id}`);

  // Clear any stale GPS data for this ambulance
  await redis.del(`${REDIS_KEYS.AMBULANCE_GPS}${deployment.ambulance_id}`);

  // Mark ambulance offline in Firebase
  firebase.updateAmbulancePosition(deployment.ambulance_id, { status: 'offline' })
    .catch(err => logger.warn('Firebase undeploy update failed', { err: err.message }));

  // Broadcast offline status so fleet map removes the ambulance marker
  wsServer.broadcast('driver_status_changed', {
    driverId: deployment.driver_id,
    ambulanceId: deployment.ambulance_id,
    status: 'offline',
    ts: Math.floor(Date.now() / 1000),
  });

  // Notify driver via FCM if undeployed by fleet manager or admin
  if (undeployedByRole !== 'driver') {
    try {
      await fcmService.sendPushNotification(deployment.driver_id, {
        notification: {
          title: 'Deployment Ended',
          body: 'Your deployment has been ended by your fleet manager. GPS tracking stopped.',
        },
        data: { action: 'deployment_ended', deploymentId: deploymentId.toString() },
      });
    } catch (err) {
      logger.warn('FCM notify undeploy failed', { err: err.message });
    }
  }

  await auditService.log({
    actorId: undeployedBy,
    actorRole: undeployedByRole,
    action: override ? 'DRIVER_UNDEPLOYED_FLOOR_OVERRIDE' : 'DRIVER_UNDEPLOYED',
    entityType: 'deployment',
    entityId: deploymentId,
    metadata: { driverId: deployment.driver_id, ambulanceId: deployment.ambulance_id, floorOverride: override || null },
  });

  logger.info('Driver undeployed', { deploymentId, ambulanceId: deployment.ambulance_id });
};

/**
 * Get the active deployment for a driver.
 * Called by the mobile app on startup to restore deployment state.
 */
const getActiveDeploymentForDriver = async (driverId) => {
  const [deployment] = await db.readQuery(
    `SELECT d.*, a.plate_number, a.model, a.status as ambulance_status,
            t.name as tenant_name
     FROM deployments d
     JOIN ambulances a ON d.ambulance_id = a.id
     JOIN tenants t ON d.tenant_id = t.id
     WHERE d.driver_id = ? AND d.status = 'active'`,
    [driverId]
  );
  return deployment || null;
};

/**
 * Get all active deployments for a tenant (fleet manager / admin view).
 */
const getActiveDeployments = async (tenantId) => {
  const query = tenantId
    ? `SELECT d.*, u.full_name as driver_name, u.phone as driver_phone,
              a.plate_number, a.model
       FROM deployments d
       JOIN users u ON d.driver_id = u.id
       JOIN ambulances a ON d.ambulance_id = a.id
       WHERE d.tenant_id = ? AND d.status = 'active'
       ORDER BY d.deployed_at DESC`
    : `SELECT d.*, u.full_name as driver_name, u.phone as driver_phone,
              a.plate_number, a.model, t.name as tenant_name
       FROM deployments d
       JOIN users u ON d.driver_id = u.id
       JOIN ambulances a ON d.ambulance_id = a.id
       JOIN tenants t ON d.tenant_id = t.id
       WHERE d.status = 'active'
       ORDER BY d.tenant_id, d.deployed_at DESC`;

  const params = tenantId ? [tenantId] : [];
  return await db.readQuery(query, params);
};

/**
 * Get deployment history for a tenant.
 */
const getDeploymentHistory = async (tenantId, page = 1, limit = 20) => {
  const offset = (page - 1) * limit;
  const params = tenantId ? [tenantId, limit, offset] : [limit, offset];
  const whereClause = tenantId ? 'WHERE d.tenant_id = ?' : '';

  const deployments = await db.readQuery(
    `SELECT d.*, u.full_name as driver_name, a.plate_number
     FROM deployments d
     JOIN users u ON d.driver_id = u.id
     JOIN ambulances a ON d.ambulance_id = a.id
     ${whereClause}
     ORDER BY d.deployed_at DESC LIMIT ? OFFSET ?`,
    params
  );

  const [{ total }] = await db.readQuery(
    `SELECT COUNT(*) as total FROM deployments d ${whereClause}`,
    tenantId ? [tenantId] : []
  );

  return { deployments, total, page, limit };
};

/**
 * Update GPS timestamp on a deployment (called from locationService on each ping).
 */
const recordGpsPing = async (driverId) => {
  await db.query(
    'UPDATE deployments SET last_gps_at = NOW(), gps_pings_today = gps_pings_today + 1 WHERE driver_id = ? AND status = "active"',
    [driverId]
  );
};

/**
 * Notify a driver to start GPS when a fleet manager deploys them remotely.
 *
 * Sends over BOTH transports for reliability: WebSocket (works on localhost / LAN
 * and needs no valid FCM token — the primary live channel) and FCM (for when the
 * app is backgrounded/killed). Previously this was FCM-only, so in any environment
 * where FCM tokens were invalid the driver's GPS never started → the ambulance
 * showed available with no location. The interval matches self-deployment (15 s)
 * so the live Redis GPS key (TTL 400 s) never lapses between pings.
 */
const notifyDriverToStartGps = async (driverId, deploymentId, ambulanceId) => {
  const data = {
    action: 'deployment_started',
    deploymentId: deploymentId.toString(),
    ambulanceId: ambulanceId.toString(),
    gpsIntervalMs: (GPS_INTERVALS.DEPLOYMENT || 15000).toString(),
  };

  // WebSocket — immediate, FCM-independent.
  try {
    wsServer.pushToUser(driverId, 'deployment_started', data);
  } catch (err) {
    logger.warn('WS deploy notify failed', { driverId, err: err.message });
  }

  // FCM — covers the app being backgrounded/killed.
  try {
    await fcmService.sendPushNotification(driverId, {
      notification: {
        title: 'You Have Been Deployed',
        body: 'Your fleet manager has deployed you. GPS tracking will start now.',
      },
      data,
    });
  } catch (err) {
    logger.warn('FCM deploy notify failed', { driverId, err: err.message });
  }
};

/**
 * Idempotent driver-side reconcile. Called when a DRIVER requests undeploy but the
 * server holds NO active deployment for them — the deployment was already ended
 * server-side (the 2-hour auto-cleanup, or a fleet reset) while their app still
 * believed it was deployed. Without this the driver got "No active deployment found"
 * and was wedged: they could neither undeploy (no row to close) nor cleanly redeploy
 * (a leftover current_driver_id / live GPS could linger). This clears any orphaned
 * driver→ambulance assignment + live GPS/lock so the app returns to a clean undeployed
 * state and can deploy again. Safely a no-op when there is no leftover state.
 *
 * Purely additive: it only runs on the path that previously threw an error, so no
 * existing deploy/undeploy behaviour changes.
 */
const reconcileUndeployedDriver = async (driverId) => {
  const ambs = await db.query(
    `SELECT a.id FROM ambulances a
     WHERE a.current_driver_id = ?
       AND NOT EXISTS (SELECT 1 FROM deployments d WHERE d.ambulance_id = a.id AND d.status = 'active')`,
    [driverId]
  );
  for (const a of ambs) {
    await db.query('UPDATE ambulances SET current_driver_id = NULL WHERE id = ?', [a.id]);
    await redis.del(`${REDIS_KEYS.AMBULANCE_GPS}${a.id}`).catch(() => {});
    await redis.del(`${REDIS_KEYS.AMBULANCE_LOCK}${a.id}`).catch(() => {});
    wsServer.broadcast('driver_status_changed', {
      driverId, ambulanceId: a.id, status: 'offline', ts: Math.floor(Date.now() / 1000),
    });
  }
  await redis.del(`${REDIS_KEYS.ACTIVE_DEPLOYMENT}${driverId}`).catch(() => {});
  logger.info('Driver undeploy reconciled (no active deployment server-side)', { driverId, clearedAmbulances: ambs.length });
  return { reconciled: ambs.length };
};

module.exports = {
  deploy,
  undeploy,
  reconcileUndeployedDriver,
  getActiveDeploymentForDriver,
  getActiveDeployments,
  getDeploymentHistory,
  recordGpsPing,
  notifyDriverToStartGps,
};
