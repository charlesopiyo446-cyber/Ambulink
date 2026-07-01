/**
 * Verification for AMBULINK AVAILABILITY minimum-floor enforcement
 * (doc §2/§4/§5/§11/§13/§15). Covers service-level guards + the new API surface.
 *
 * Service-level tests are deterministic (they set up a controlled eligible unit /
 * known admin counts on tenant 1, then restore everything). API tests hit the
 * live server. Tenant-1 floors are restored to defaults at the end.
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const avail = require('./src/services/availability/availabilityService');

const PORT = process.env.TEST_PORT || 3000;
let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? ' — ' + extra : ''}`); c ? pass++ : fail++; };

function req(method, path, body, token) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } },
      res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', () => resolve({ status: 0, body: null })); if (data) r.write(data); r.end();
  });
}
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body?.data?.accessToken;
const setPolicy = (tid, p) => db.query(
  'UPDATE tenants SET min_available_ambulances=?, min_available_admins=?, availability_policy_enabled=?, availability_warn_threshold=? WHERE id=?',
  [p.minAmb, p.minAdm, p.enabled, p.warn, tid]);
const threw = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };

const TID = 1;

(async () => {
  // snapshot original tenant-1 policy to restore later
  const [orig] = await db.query('SELECT min_available_ambulances a, min_available_admins b, availability_policy_enabled c, availability_warn_threshold d FROM tenants WHERE id=?', [TID]);
  const admins = await db.query("SELECT id FROM users WHERE tenant_id=? AND role IN ('hospital_admin','hospital_sysadmin') AND is_active=1", [TID]);
  const adminIds = admins.map(a => a.id);
  // clear any leftover busy flags so counts are deterministic
  for (const id of adminIds) { try { await redis.del(`ambulink:admin:busy:${id}`); } catch (_) {} }

  let testDeploymentId = null, testAmbId = null, otherAmbId = null;
  try {
    console.log('\n=== §5 Admin floor (service) ===');
    const R = await avail.countReachableAdmins(TID);
    ok('reachable admins counted', R >= 2, `R=${R}`);
    const someAdmin = adminIds[0];

    await setPolicy(TID, { minAmb: 0, minAdm: R, enabled: 1, warn: 2 }); // floor = current reachable
    ok('Busy blocked at floor', !!(await threw(() => avail.assertBusyAllowed(TID, someAdmin, { actorRole: 'hospital_admin' }))));
    ok('Busy override needs override role (admin denied)', !!(await threw(() => avail.assertBusyAllowed(TID, someAdmin, { force: true, actorRole: 'hospital_admin' }))));
    const ov = await avail.assertBusyAllowed(TID, someAdmin, { force: true, actorRole: 'super_admin' });
    ok('Busy override allowed for super_admin', ov && ov.overridden === true, JSON.stringify(ov));

    await setPolicy(TID, { minAmb: 0, minAdm: R - 1, enabled: 1, warn: 2 });
    ok('Busy allowed above floor', (await threw(() => avail.assertBusyAllowed(TID, someAdmin, { actorRole: 'hospital_admin' }))) === null);

    await setPolicy(TID, { minAmb: 0, minAdm: 99, enabled: 0, warn: 2 }); // policy OFF
    ok('Busy allowed when policy disabled', (await threw(() => avail.assertBusyAllowed(TID, someAdmin, { actorRole: 'hospital_admin' }))) === null);

    console.log('\n=== §4 Ambulance floor (service) ===');
    // Build one controlled eligible unit for tenant 1.
    const [drv] = await db.query("SELECT id FROM users WHERE tenant_id=? AND role='driver' AND is_active=1 LIMIT 1", [TID]);
    const ambs = await db.query("SELECT id FROM ambulances WHERE tenant_id=? AND is_active=1 ORDER BY id LIMIT 2", [TID]);
    if (drv && ambs.length >= 1) {
      testAmbId = ambs[0].id;
      otherAmbId = ambs[1]?.id || null;
      // make testAmb eligible + deployed
      await db.query("UPDATE ambulances SET status='available', current_driver_id=?, fuel_level=100, insurance_expiry='2030-01-01' WHERE id=?", [drv.id, testAmbId]);
      await db.query("UPDATE deployments SET status='inactive' WHERE driver_id=? AND status='active'", [drv.id]);
      const dep = await db.query("INSERT INTO deployments (driver_id, ambulance_id, tenant_id, deployed_by, deployment_source, status) VALUES (?,?,?,?, 'self','active')", [drv.id, testAmbId, TID, drv.id]);
      testDeploymentId = dep.insertId;

      const E = await avail.countEligibleAmbulances(TID);
      ok('controlled eligible unit counted', E >= 1, `E=${E}`);

      await setPolicy(TID, { minAmb: E, minAdm: 0, enabled: 1, warn: 2 }); // floor = current eligible
      ok('undeploy of eligible last unit blocked', !!(await threw(() => avail.assertUndeployAllowed(TID, testAmbId, { actorRole: 'driver' }))));
      const aov = await avail.assertUndeployAllowed(TID, testAmbId, { force: true, actorRole: 'super_admin' });
      ok('undeploy override allowed for super_admin', aov && aov.overridden === true, JSON.stringify(aov));

      if (otherAmbId) {
        // otherAmb is NOT eligible (not deployed) → undeploying it must not be floor-blocked
        ok('undeploy of NON-eligible unit not blocked', (await threw(() => avail.assertUndeployAllowed(TID, otherAmbId, { actorRole: 'driver' }))) === null);
      }

      await setPolicy(TID, { minAmb: E - 1, minAdm: 0, enabled: 1, warn: 2 });
      ok('undeploy allowed above floor', (await threw(() => avail.assertUndeployAllowed(TID, testAmbId, { actorRole: 'driver' }))) === null);
    } else {
      console.log('  SKIP — no driver/ambulance in tenant 1 to build controlled unit');
    }

    console.log('\n=== §11/§13 Snapshot ===');
    await setPolicy(TID, { minAmb: 1, minAdm: 1, enabled: 1, warn: 2 });
    const snap = await avail.getTenantAvailability(TID);
    ok('snapshot has ambulances+admins+level', !!(snap.ambulances && snap.admins && snap.level), JSON.stringify(snap.level));
    ok('levelFor RED below floor', avail.levelFor(0, 1, 2) === 'RED');
    ok('levelFor ORANGE at floor', avail.levelFor(1, 1, 2) === 'ORANGE');
    ok('levelFor GREEN above warn', avail.levelFor(5, 1, 2) === 'GREEN');

    console.log('\n=== API surface ===');
    const HA = await login('+256771000001');
    const sysRow = await db.query("SELECT phone FROM users WHERE id=? ", [adminIds.find(id => id !== 2) || adminIds[0]]);
    const [{ phone: sysPhone } = {}] = await db.query("SELECT phone FROM users WHERE tenant_id=? AND role='hospital_sysadmin' AND is_active=1 LIMIT 1", [TID]);
    const SYS = sysPhone ? await login(sysPhone) : null;
    const [{ phone: saPhone } = {}] = await db.query("SELECT phone FROM users WHERE role='super_admin' AND is_active=1 LIMIT 1");
    const SA = saPhone ? await login(saPhone) : null;
    const [{ phone: clPhone } = {}] = await db.query("SELECT phone FROM users WHERE role='client' AND is_active=1 LIMIT 1");
    const CL = clPhone ? await login(clPhone) : null;

    let r = await req('GET', '/tenants/availability', null, SYS || HA);
    ok('GET /tenants/availability → 200', r.status === 200, `status ${r.status}`);
    ok('availability payload has level', !!r.body?.data?.level, JSON.stringify(r.body?.data?.level));

    if (SYS) {
      r = await req('PATCH', '/tenants/availability-policy', { min_available_admins: 5 }, SYS);
      ok('sysadmin sets own floor → 200', r.status === 200, `status ${r.status}`);
      // now HA going Busy should be blocked (floor 5 > 2 reachable)
      r = await req('PATCH', '/users/me/availability', { available: false }, HA);
      ok('admin Busy blocked below floor (API) → 400', r.status === 400, `status ${r.status} ${r.body?.error?.message || r.body?.message || ''}`);
      // restore floor and clear
      r = await req('PATCH', '/tenants/availability-policy', { min_available_admins: 1 }, SYS);
      ok('sysadmin restores floor → 200', r.status === 200);
      r = await req('PATCH', '/users/me/availability', { available: true }, HA);
      ok('admin back to available → 200', r.status === 200);
      // tenant sysadmin cannot target another tenant
      r = await req('PATCH', '/tenants/availability-policy', { tenantId: 2, min_available_admins: 1 }, SYS);
      ok('sysadmin cannot configure another tenant → 403', r.status === 403, `status ${r.status}`);
    } else { console.log('  SKIP — no sysadmin login'); }

    if (SA) {
      r = await req('GET', '/tenants/availability?tenantId=1', null, SA);
      ok('super_admin reads any tenant availability → 200', r.status === 200, `status ${r.status}`);
    } else { console.log('  SKIP — no super_admin login'); }

    if (CL) {
      r = await req('GET', '/tenants/availability', null, CL);
      ok('client forbidden from availability → 403', r.status === 403, `status ${r.status}`);
    }
  } catch (e) {
    fail++; console.log('  ERROR', e.message, e.stack);
  } finally {
    // ---- restore everything ----
    if (testDeploymentId) await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE id=?", [testDeploymentId]).catch(() => {});
    if (testAmbId) await db.query("UPDATE ambulances SET status='offline', current_driver_id=NULL WHERE id=?", [testAmbId]).catch(() => {});
    for (const id of adminIds) { try { await redis.del(`ambulink:admin:busy:${id}`); } catch (_) {} }
    if (orig) await db.query('UPDATE tenants SET min_available_ambulances=?, min_available_admins=?, availability_policy_enabled=?, availability_warn_threshold=? WHERE id=?',
      [orig.a, orig.b, orig.c, orig.d, TID]).catch(() => {});
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
    process.exit(fail ? 1 : 0);
  }
})();
