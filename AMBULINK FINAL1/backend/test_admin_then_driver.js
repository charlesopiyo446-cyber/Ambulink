/**
 * Verifies the dual-confirmation gap fix: if a Hospital Admin accepts an EMERGENCY
 * (Step 1) BEFORE the driver taps Accept, the driver's accept must still succeed
 * (Step 2) instead of returning 404 "No pending assignment found for you".
 *
 * Flow: driver self-deploys + seeds GPS → client SOS (engine notifies driver) →
 * admin accepts → driver accepts (must be 200 accepted:true).
 */
const http = require('http');
const PORT = process.env.TEST_PORT || 3000;
let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body.data?.accessToken;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const AMB = 1; // active, tenant-1, deployable ambulance (37 is inactive/maintenance)

(async () => {
  const HA = await login('+256771000001');
  const DR = await login('+256771000010');
  const CL = await login('+256771000020');
  ok('logins (HA/DR/CL)', !!HA && !!DR && !!CL);
  if (!HA || !DR || !CL) return done();

  // Ensure the driver is deployed to AMB with FRESH GPS so the engine can pick it.
  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {}); // clear any stale deployment
  const dep = await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  ok('driver self-deploy', dep.status === 200 || dep.status === 201, `status ${dep.status} ${JSON.stringify(dep.body?.error || '')}`);
  await req('POST', '/location/update', {
    ambulanceId: AMB, lat: 0.347, lng: 32.582, accuracy_m: 12, speed_kmh: 0, heading: 0,
    ts: Math.floor(Date.now() / 1000),
  }, DR);

  // Client SOS near that GPS → dispatch engine notifies the deployed driver.
  let r = await req('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, emergency_type: 'cardiac' }, CL);
  ok('client SOS created', r.status === 200 || r.status === 201, `status ${r.status}`);
  const reqId = r.body.data?.requestId;
  if (!reqId) return done();

  await sleep(1500); // let the engine create the notified assignment

  // Admin accepts FIRST (Step 1) — this previously blocked the driver's accept.
  r = await req('PATCH', `/requests/${reqId}/accept`, { ambulanceId: AMB }, HA);
  ok('admin accept (Step 1)', r.status === 200, `status ${r.status} ${JSON.stringify(r.body?.error || '')}`);

  // Driver now confirms (Step 2) — must succeed, NOT 404.
  r = await req('PATCH', `/requests/${reqId}/driver-accept`, {}, DR);
  ok('driver accept AFTER admin accept → 200 (gap fix)', r.status === 200, `status ${r.status} ${JSON.stringify(r.body?.error || r.body?.message || '')}`);
  ok('driver accept returns accepted:true', r.body?.data?.accepted === true, JSON.stringify(r.body?.data || ''));

  // Cleanup: complete-cancel the trip and undeploy so state is clean.
  await req('PATCH', `/requests/${reqId}/cancel`, { reason: 'test cleanup' }, HA).catch(() => {});
  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {});

  done();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

function done() { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }
