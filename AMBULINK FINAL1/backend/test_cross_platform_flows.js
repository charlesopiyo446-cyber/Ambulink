/**
 * Cross-platform flow test — replicates the EXACT request payloads the mobile and
 * web clients send, to prove:
 *   • drivers can self-deploy from BOTH mobile and web
 *   • clients can launch emergency AND non-emergency bookings from BOTH mobile and web
 *   • clients can cancel (the web/mobile cancel sends no reason — must not 400)
 *
 * Backend endpoints already pass with "correct" payloads; this catches client/server
 * contract mismatches (field names, missing required fields) that fail the real apps.
 */
const http = require('http');
const db = require('./src/config/database');

const PORT = process.env.TEST_PORT || 3000;
const TID = 1;
let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? ' — ' + extra : ''}`); c ? pass++ : fail++; };

function req(method, path, body, token, sendBody = true) {
  return new Promise((resolve) => {
    const data = (body !== undefined && body !== null) ? JSON.stringify(body) : (sendBody && body === null ? null : null);
    const headers = { ...(token ? { Authorization: 'Bearer ' + token } : {}) };
    if (data !== null) headers['Content-Type'] = 'application/json';
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + path, method, headers },
      res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', () => resolve({ status: 0, body: null })); if (data !== null) r.write(data); r.end();
  });
}
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body?.data?.accessToken;
const ok2xx = (s) => s >= 200 && s < 300;
const futureISO = () => new Date(Date.now() + 3 * 3600 * 1000).toISOString();

(async () => {
  const cleanup = [];
  const [origFloor] = await db.query('SELECT min_available_ambulances a FROM tenants WHERE id=?', [TID]);
  try {
    const DR = await login('+256771000010');
    const CL = await login('+256771000020');
    ok('driver + client login', !!DR && !!CL);
    const [amb] = await db.query(
      `SELECT id FROM ambulances WHERE tenant_id=? AND is_active=1 AND status<>'maintenance' LIMIT 1`, [TID]);
    const ambId = amb.id;
    // floor 0 so the driver self-undeploy between deploy tests is never blocked
    await db.query('UPDATE tenants SET min_available_ambulances=0 WHERE id=?', [TID]);

    console.log('\n=== Driver deploy (both platforms) ===');
    await req('POST', '/deployment/undeploy', null, DR); // clear any stale deployment
    // MOBILE payload: DeploymentScreen sends { ambulanceId }
    let r = await req('POST', '/deployment/deploy/self', { ambulanceId: ambId }, DR);
    ok('MOBILE driver self-deploy { ambulanceId }', r.status === 201, `got ${r.status} ${JSON.stringify(r.body?.error||'')}`);
    ok('  undeploy (end shift)', (await req('POST', '/deployment/undeploy', null, DR)).status === 200);
    // WEB payload: DriverConsolePage sends { ambulanceId, deviceModel: 'web' }
    r = await req('POST', '/deployment/deploy/self', { ambulanceId: parseInt(ambId), deviceModel: 'web' }, DR);
    ok('WEB driver self-deploy { ambulanceId, deviceModel }', r.status === 201, `got ${r.status} ${JSON.stringify(r.body?.error||'')}`);
    ok('  undeploy (end shift)', (await req('POST', '/deployment/undeploy', null, DR)).status === 200);

    console.log('\n=== Client emergency (both platforms) ===');
    // MOBILE HomeScreen payload
    r = await req('POST', '/requests/emergency', { scene_lat: 0.347, scene_lng: 32.582, scene_accuracy_m: 20, emergency_type: 'cardiac', ambulances_needed: 1 }, CL);
    ok('MOBILE emergency SOS', r.status === 201, `got ${r.status}`);
    const e1 = r.body?.data?.requestId; if (e1) cleanup.push(e1);
    // WEB MyRequestsPage payload
    r = await req('POST', '/requests/emergency', { scene_lat: 0.348, scene_lng: 32.583, scene_accuracy_m: 50, emergency_type: 'accident', ambulances_needed: 1 }, CL);
    ok('WEB emergency SOS', r.status === 201, `got ${r.status}`);
    const e2 = r.body?.data?.requestId; if (e2) cleanup.push(e2);

    console.log('\n=== Client cancel (no-reason payloads) ===');
    // WEB TrackingPage cancels with an EMPTY object body
    ok('WEB cancel { } (no reason)', e1 ? (await req('PATCH', `/requests/${e1}/cancel`, {}, CL)).status === 200 : false);
    // MOBILE cancelRequest mutation sends NO body at all
    ok('MOBILE cancel (no body)', e2 ? (await req('PATCH', `/requests/${e2}/cancel`, null, CL)).status === 200 : false);

    console.log('\n=== Client non-emergency booking (both platforms) ===');
    // MOBILE BookingScreen payload
    r = await req('POST', '/requests/non-emergency', { destination_address: 'Lacor Hospital', scene_lat: 0.347, scene_lng: 32.582, pickup_at: futureISO(), notes: 'mobile booking' }, CL);
    ok('MOBILE non-emergency booking', r.status === 201, `got ${r.status} ${JSON.stringify(r.body?.error||'')}`);
    if (r.body?.data?.requestId) cleanup.push(r.body.data.requestId);
    // WEB BookingPage payload
    r = await req('POST', '/requests/non-emergency', { destination_address: 'Gulu RRH', payment_method: 'none', preferred_tenant_id: TID, scene_lat: 0.348, scene_lng: 32.583 }, CL);
    ok('WEB non-emergency booking', r.status === 201, `got ${r.status} ${JSON.stringify(r.body?.error||'')}`);
    if (r.body?.data?.requestId) cleanup.push(r.body.data.requestId);

    console.log('\n=== Regression: admin cancel WITH reason still works ===');
    r = await req('POST', '/requests/emergency', { scene_lat: 0.347, scene_lng: 32.582, emergency_type: 'general' }, CL);
    const e3 = r.body?.data?.requestId; if (e3) cleanup.push(e3);
    ok('cancel WITH reason still accepted', e3 ? (await req('PATCH', `/requests/${e3}/cancel`, { reason: 'audit reason' }, CL)).status === 200 : false);

  } catch (e) {
    fail++; console.log('  ERROR', e.message);
  } finally {
    for (const id of cleanup) { await db.query('DELETE FROM dispatch_assignments WHERE request_id=?', [id]).catch(()=>{}); await db.query('DELETE FROM dispatch_requests WHERE id=?', [id]).catch(()=>{}); }
    await req('POST', '/deployment/undeploy', null, await login('+256771000010')).catch(()=>{});
    if (origFloor) await db.query('UPDATE tenants SET min_available_ambulances=? WHERE id=?', [origFloor.a, TID]).catch(()=>{});
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
    process.exit(fail ? 1 : 0);
  }
})();
