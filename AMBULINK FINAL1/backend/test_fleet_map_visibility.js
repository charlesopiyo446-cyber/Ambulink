/**
 * Fleet-map visibility (the authoritative source the web/mobile maps reconcile to):
 *   • a DEPLOYED ambulance with live GPS appears in getFleetLocations(tenant)
 *   • it is TENANT-SCOPED (not visible to another tenant)
 *   • on UNDEPLOY it disappears IMMEDIATELY (live Redis key cleared + DB fallback
 *     excludes offline/driverless units)
 *
 * The web LiveMapPage / mobile FleetMapScreen now REBUILD their marker set from this
 * endpoint every 15 s (and drop a unit instantly on the driver_status_changed=offline
 * WS event), so proving this source is correct proves the maps prune undeployed units.
 */
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const locationService = require('./src/services/location/locationService');
const deploymentService = require('./src/services/deployment/deploymentService');
const { REDIS_KEYS, REDIS_TTL } = require('./src/config/constants');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? ' — ' + extra : ''}`); c ? pass++ : fail++; };
const inFleet = (list, ambId) => list.some(x => String(x.ambulanceId) === String(ambId));

const TENANT_A = 1, TENANT_B = 2;

(async () => {
  let depId = null, ambId = null, driverId = null;
  try {
    const [driver] = await db.query("SELECT id FROM users WHERE tenant_id=? AND role='driver' AND is_active=1 LIMIT 1", [TENANT_A]);
    const [amb] = await db.query(
      `SELECT id FROM ambulances WHERE tenant_id=? AND is_active=1 AND status<>'maintenance'
         AND id NOT IN (SELECT ambulance_id FROM deployments WHERE status='active') LIMIT 1`, [TENANT_A]);
    if (!driver || !amb) { console.log('  SKIP — no free driver/ambulance in tenant 1'); process.exit(0); }
    driverId = driver.id; ambId = amb.id;

    // clean any stale active deployment for this driver
    await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE driver_id=? AND status='active'", [driverId]);

    // === Deploy + seed live GPS ===
    const dep = await deploymentService.deploy({
      driverId, ambulanceId: ambId, tenantId: TENANT_A,
      deployedBy: driverId, deploymentSource: 'self', deviceInfo: null, notes: 'fleet-map test',
    });
    depId = dep.deploymentId;
    const now = Math.floor(Date.now() / 1000);
    await redis.hmset(`${REDIS_KEYS.AMBULANCE_GPS}${ambId}`, {
      lat: '0.3476', lng: '32.5825', accuracy_m: '10', speed_kmh: '0', heading: '0', ts: String(now), status: 'live', driver_state: 'available',
    });
    await redis.expire(`${REDIS_KEYS.AMBULANCE_GPS}${ambId}`, REDIS_TTL.GPS);

    const fleetA = await locationService.getFleetLocations(TENANT_A);
    ok('deployed unit APPEARS on its tenant fleet map', inFleet(fleetA, ambId), `amb ${ambId}`);

    const fleetB = await locationService.getFleetLocations(TENANT_B);
    ok('deployed unit is TENANT-SCOPED (absent from another tenant)', !inFleet(fleetB, ambId));

    // === Undeploy → must disappear immediately from the authoritative source ===
    await deploymentService.undeploy({ deploymentId: depId, undeployedBy: driverId, undeployedByRole: 'super_admin', force: true });
    depId = null;

    const fleetAfter = await locationService.getFleetLocations(TENANT_A);
    ok('undeployed unit DISAPPEARS immediately from fleet map', !inFleet(fleetAfter, ambId), `amb ${ambId}`);

    const liveKey = await redis.hgetall(`${REDIS_KEYS.AMBULANCE_GPS}${ambId}`);
    ok('live Redis GPS key cleared on undeploy', !liveKey || !liveKey.lat);

  } catch (e) {
    fail++; console.log('  ERROR', e.message);
  } finally {
    if (depId) await deploymentService.undeploy({ deploymentId: depId, undeployedBy: driverId, undeployedByRole: 'super_admin', force: true }).catch(() => {});
    if (ambId) { await redis.del(`${REDIS_KEYS.AMBULANCE_GPS}${ambId}`).catch(() => {}); await db.query("UPDATE ambulances SET status='offline', current_driver_id=NULL WHERE id=?", [ambId]).catch(() => {}); }
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
    process.exit(fail ? 1 : 0);
  }
})();
