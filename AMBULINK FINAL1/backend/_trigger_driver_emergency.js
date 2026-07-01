/**
 * Fire an emergency dispatched to driver +256701000006 (user 261, tenant 1) and
 * AUTO-APPROVE as admin so the gate opens → driver gets the emergency_dispatch popup.
 * Leaves the trip at "awaiting driver confirm" so you can drive the driver screens.
 *   node _trigger_driver_emergency.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const PORT = parseInt(process.argv[2] || '3000', 10);
const PW = 'Ambulink@123';
const AMB = 2;                 // UBJ 002A — deploy to our driver
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function req(m, p, b, t) {
  return new Promise((res) => {
    const pd = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + p, method: m,
      headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } },
      x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); });
    if (pd) r.write(pd); r.end();
  });
}
const login = (phone) => req('POST', '/auth/login', { phone, password: PW }).then(r => r.b.data?.accessToken);

(async () => {
  console.log('=== TRIGGER emergency → DRIVER +256701000006 (auto-approve gate) ===\n');

  // clean slate so OUR driver's unit is the nearest free one
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted')");
  await db.query("UPDATE ambulances SET status='available' WHERE tenant_id=1 AND status='dispatched'");
  let c = '0'; do { const [n, k] = await redis.client.scan(c, 'MATCH', 'ambulink:dispatch:amb:*', 'COUNT', 100); c = n; for (const x of k) await redis.client.del(x); } while (c !== '0');

  const DR = await login('+256701000006');   // driver (user 261)
  const CL = await login('+256701000901');   // client
  const HA = await login('+256701000002');   // hospital_admin
  if (!DR || !CL || !HA) { console.log('LOGIN FAILED', { DR: !!DR, CL: !!CL, HA: !!HA }); return done(); }
  console.log('logins OK (driver/client/admin)');

  // Deploy AMB 2 to our driver + seed GPS near the scene (nearest unit)
  const dep = await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  console.log('driver deploy amb ' + AMB + ':', (dep.s === 200 || dep.s === 201) ? 'OK' : JSON.stringify(dep.b));
  await req('POST', '/location/update', { ambulanceId: AMB, lat: 0.3460, lng: 32.5810, accuracy_m: 8, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR);

  // Client streams location + fires SOS
  await req('POST', '/client/location', { lat: 0.3471, lng: 32.5821, accuracy_m: 10 }, CL);
  const em = await req('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, scene_accuracy_m: 10, emergency_type: 'cardiac', notes: 'TEST — driver screen test' }, CL);
  const reqId = em.b.data?.requestId;
  console.log('emergency created:', em.s === 201 ? 'OK' : JSON.stringify(em.b), 'reqId=' + reqId);
  await sleep(2500);

  const asg = (await db.query('SELECT id,ambulance_id,status FROM dispatch_assignments WHERE request_id=? ORDER BY id DESC LIMIT 1', [reqId]))[0];
  console.log('assignment:', JSON.stringify(asg), '(should be pending_approval on amb ' + AMB + ')');
  if (asg && Number(asg.ambulance_id) !== AMB) console.log('  !! dispatched to amb ' + asg.ambulance_id + ', NOT our driver — check nearest-unit logic');

  // AUTO-APPROVE as admin → opens the gate → driver gets emergency_dispatch
  const ap = await req('PATCH', `/requests/${reqId}/accept`, {}, HA);
  console.log('admin approve:', ap.s === 200 ? 'OK (gate opened)' : JSON.stringify(ap.b));
  await sleep(1500);

  const asg2 = (await db.query('SELECT status FROM dispatch_assignments WHERE request_id=? ORDER BY id DESC LIMIT 1', [reqId]))[0];
  console.log('assignment after approve:', asg2?.status, '(driver should now have the dispatch popup)');

  console.log('\n>>> DRIVER popup should now be on the web driver screen. reqId=' + reqId);
  console.log('>>> On screen: tap CONFIRM / "Going to scene", then progress trip status (en route → on scene → on board → complete).');
  done();
})().catch(e => { console.error(e); done(); });

function done() { setTimeout(() => process.exit(0), 500); }
