/**
 * Troubleshoot: is a DEPLOYED ambulance correctly visible on the live fleet map for
 * EVERYONE with fleet-map access, scoped BY TENANT?
 *
 * Deploys a tenant-1 ambulance with fresh GPS, then checks GET /location/fleet (the
 * authoritative source every web/mobile fleet map reconciles to) for each role:
 *   • same-tenant fleet_manager / hospital_admin / hospital_sysadmin  → MUST see it
 *   • a DIFFERENT tenant's admin                                       → MUST NOT see it
 *   • super_admin (no tenant scope)                                    → sees it (all tenants)
 *   • /deployment/fleet-overview (cross-tenant roster)                 → shows it
 * Then undeploys and confirms it disappears immediately for the tenant.
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const deploymentService = require('./src/services/deployment/deploymentService');
const locationService = require('./src/services/location/locationService');
const { REDIS_KEYS, REDIS_TTL } = require('./src/config/constants');

const PORT = process.env.TEST_PORT || 3000;
const TID = 1;
let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? ' — ' + extra : ''}`); c ? pass++ : fail++; };

function req(method, path, token) {
  return new Promise((resolve) => {
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}) } },
      res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', () => resolve({ status: 0, body: null })); r.end();
  });
}
const login = (phone) => new Promise(res => {
  if (!phone) return res(null);
  const data = JSON.stringify({ phone, password: 'Password123!' });
  const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1/auth/login', method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } },
    x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res(JSON.parse(d)?.data?.accessToken || null); } catch { res(null); } }); });
  r.on('error', () => res(null)); r.write(data); r.end();
});
const fleetHasAmb = async (token, ambId) => {
  const r = await req('GET', '/location/fleet', token);
  if (r.status !== 200) return { status: r.status, has: false };
  const list = Array.isArray(r.body?.data) ? r.body.data : [];
  return { status: r.status, has: list.some(x => String(x.ambulanceId) === String(ambId)) };
};

(async () => {
  let depId = null, ambId = null, driverId = null;
  const [origFloor] = await db.query('SELECT min_available_ambulances a FROM tenants WHERE id=?', [TID]);
  try {
    // logins
    const phoneOf = async (role, tid) => (await db.query(`SELECT phone FROM users WHERE role=? AND tenant_id=? AND is_active=1 LIMIT 1`, [role, tid]))[0]?.phone;
    const FM = await login(await phoneOf('fleet_manager', TID));
    const HA = await login('+256771000001');
    const SYS = await login(await phoneOf('hospital_sysadmin', TID));
    const [saPhone] = await db.query("SELECT phone FROM users WHERE role='super_admin' AND is_active=1 LIMIT 1");
    const SA = await login(saPhone?.phone);
    const [otherAdmin] = await db.query("SELECT phone, tenant_id FROM users WHERE role IN ('hospital_admin','hospital_sysadmin') AND tenant_id <> ? AND is_active=1 LIMIT 1", [TID]);
    const OTHER = await login(otherAdmin?.phone);

    // pick + deploy a free tenant-1 ambulance with fresh GPS
    const [drv] = await db.query("SELECT id FROM users WHERE tenant_id=? AND role='driver' AND is_active=1 LIMIT 1", [TID]);
    const [amb] = await db.query(`SELECT id FROM ambulances WHERE tenant_id=? AND is_active=1 AND status<>'maintenance' AND id NOT IN (SELECT ambulance_id FROM deployments WHERE status='active') LIMIT 1`, [TID]);
    driverId = drv.id; ambId = amb.id;
    await db.query("UPDATE tenants SET min_available_ambulances=0 WHERE id=?", [TID]);
    await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE driver_id=? AND status='active'", [driverId]);
    const dep = await deploymentService.deploy({ driverId, ambulanceId: ambId, tenantId: TID, deployedBy: driverId, deploymentSource: 'self', deviceInfo: null, notes: 'visibility test' });
    depId = dep.deploymentId;
    const now = Math.floor(Date.now() / 1000);
    await redis.hmset(`${REDIS_KEYS.AMBULANCE_GPS}${ambId}`, { lat: '0.3476', lng: '32.5825', accuracy_m: '10', speed_kmh: '0', heading: '0', ts: String(now), status: 'live', driver_state: 'available' });
    await redis.expire(`${REDIS_KEYS.AMBULANCE_GPS}${ambId}`, REDIS_TTL.GPS);

    console.log(`\n=== Deployed ambulance ${ambId} (tenant ${TID}) visibility ===`);
    let v;
    v = await fleetHasAmb(FM, ambId);  ok('Fleet Manager (same tenant) sees it', FM ? v.has : false, `status ${v.status}`);
    v = await fleetHasAmb(HA, ambId);  ok('Hospital Admin (same tenant) sees it', v.has, `status ${v.status}`);
    v = await fleetHasAmb(SYS, ambId); ok('Hospital Sysadmin (same tenant) sees it', SYS ? v.has : false, `status ${v.status}`);
    v = await fleetHasAmb(SA, ambId);  ok('Super Admin sees it (all tenants)', SA ? v.has : false, `status ${v.status}`);

    if (OTHER) { v = await fleetHasAmb(OTHER, ambId); ok(`Other tenant (${otherAdmin.tenant_id}) admin does NOT see it (isolation)`, !v.has, `status ${v.status}`); }
    else { console.log('  SKIP — no other-tenant admin login (custom password?)'); }
    // service-level isolation belt-and-suspenders
    const otherTid = otherAdmin?.tenant_id || 2;
    const svcOther = await locationService.getFleetLocations(otherTid);
    ok('getFleetLocations(otherTenant) excludes it', !svcOther.some(x => String(x.ambulanceId) === String(ambId)));

    // cross-tenant deployment roster
    if (FM) { const r = await req('GET', '/deployment/fleet-overview', FM); const list = r.body?.data?.deployments || []; ok('Fleet overview roster shows the deployment', list.some(d => String(d.ambulance_id) === String(ambId)), `status ${r.status}`); }

    console.log('\n=== After UNDEPLOY (must disappear immediately) ===');
    await deploymentService.undeploy({ deploymentId: depId, undeployedBy: driverId, undeployedByRole: 'super_admin', force: true });
    depId = null;
    v = await fleetHasAmb(HA, ambId); ok('Same-tenant admin no longer sees it', !v.has, `status ${v.status}`);

  } catch (e) {
    fail++; console.log('  ERROR', e.message);
  } finally {
    if (depId) await deploymentService.undeploy({ deploymentId: depId, undeployedBy: driverId, undeployedByRole: 'super_admin', force: true }).catch(()=>{});
    if (ambId) { await redis.del(`${REDIS_KEYS.AMBULANCE_GPS}${ambId}`).catch(()=>{}); await db.query("UPDATE ambulances SET status='offline', current_driver_id=NULL WHERE id=?", [ambId]).catch(()=>{}); }
    if (origFloor) await db.query("UPDATE tenants SET min_available_ambulances=? WHERE id=?", [origFloor.a, TID]).catch(()=>{});
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
    process.exit(fail ? 1 : 0);
  }
})();
