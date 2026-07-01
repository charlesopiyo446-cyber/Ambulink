/**
 * Actor verification — FLEET MANAGER (UC-FM1..FM18). Tenant-scoped fleet ops.
 *   node _test_uc_fleet_manager.js [port]
 */
const http = require('http');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (uc, n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${uc}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };
function req(method, path, body, token) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } },
      res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ s: res.statusCode, b: JSON.parse(d) }); } catch { resolve({ s: res.statusCode, b: d }); } }); });
    if (data) r.write(data); r.end();
  });
}
const login = async (phone, pw = 'Password123!') => (await req('POST', '/auth/login', { phone, password: pw })).b.data?.accessToken;
const rnd = Math.floor(Math.random() * 1000000);
const FREE_DRIVER = 7; // +256771000012, tenant 1

(async () => {
  console.log('=== FLEET MANAGER use cases (UC-FM1..FM18) ===\n');
  const FM = await login('+256771000003');
  ok('UC-FM1', 'login', !!FM);
  if (!FM) return done();

  ok('UC-FM2', 'fleet map (real-time, tenant-scoped)', (await req('GET', '/location/fleet', null, FM)).s === 200);
  const vl = await req('GET', '/ambulances', null, FM);
  const ambList = vl.b.data?.ambulances ?? vl.b.data;
  ok('UC-FM3', 'view vehicle list', vl.s === 200 && Array.isArray(ambList));
  const someAmbId = Array.isArray(ambList) && ambList[0]?.id;
  ok('UC-FM4', 'view vehicle details', someAmbId ? (await req('GET', '/ambulances/' + someAmbId, null, FM)).s === 200 : false, 'amb ' + someAmbId);
  ok('UC-FM9', 'view active deployments', (await req('GET', '/deployment/active', null, FM)).s === 200);
  ok('UC-FM10', 'view deployment history', (await req('GET', '/deployment/history', null, FM)).s === 200);
  ok('UC-FM11/17', 'view user/driver list', (await req('GET', '/users?role=driver', null, FM)).s === 200);
  ok('UC-FM12', 'view driver performance', (await req('GET', '/reports/driver-performance/5', null, FM)).s === 200);
  ok('UC-FM13', 'view fleet reports (utilisation)', (await req('GET', '/reports/fleet-utilization', null, FM)).s === 200);
  ok('UC-FM14', 'view fleet health alerts', (await req('GET', '/ambulances/fleet-health', null, FM)).s === 200);
  ok('UC-FM16', 'view coordination panel', (await req('GET', '/requests/coordination/pending', null, FM)).s === 200);
  ok('UC-FM18', 'ambulance distance & ETA (directions)', (await req('GET', '/location/directions?originLat=0.34&originLng=32.58&destLat=0.35&destLng=32.59', null, FM)).s === 200);

  // UC-FM15 — manage incidents (list + resolve if any exist)
  const inc = await req('GET', '/incidents', null, FM);
  const incList = inc.b.data?.incidents ?? inc.b.data;
  ok('UC-FM15a', 'view incidents', inc.s === 200 && Array.isArray(incList));
  const openInc = Array.isArray(incList) && incList.find(i => i.resolution_status && !['resolved', 'closed'].includes(i.resolution_status));
  if (openInc) ok('UC-FM15b', 'resolve incident', (await req('PATCH', `/incidents/${openInc.id}/status`, { resolution_status: 'resolved' }, FM)).s === 200);
  else console.log('  SKIP  UC-FM15b  resolve incident (no open incidents)');

  // UC-FM5 — add ambulance (FM cannot DELETE; leave it, deactivate via update)
  const cAmb = await req('POST', '/ambulances', { plate_number: `FM-${rnd}`, model: 'Test' }, FM);
  const ambId = cAmb.b.data?.id ?? cAmb.b.data?.ambulance?.id;
  ok('UC-FM5a', 'add ambulance', cAmb.s === 201 && !!ambId, 'status ' + cAmb.s);
  if (ambId) {
    ok('UC-FM5b', 'update ambulance', (await req('PATCH', `/ambulances/${ambId}`, { model: 'Test2', capacity: 2 }, FM)).s === 200);
    // UC-FM6 — assign driver
    ok('UC-FM6', 'assign driver to ambulance', (await req('PATCH', `/ambulances/${ambId}/assign-driver`, { driverId: FREE_DRIVER }, FM)).s === 200);
    // UC-FM7/FM8 — managed deploy then undeploy
    const md = await req('POST', '/deployment/deploy/managed', { driverId: FREE_DRIVER, ambulanceId: ambId }, FM);
    ok('UC-FM7', 'deploy driver remotely (managed)', md.s === 200 || md.s === 201, 'status ' + md.s);
    const deploymentId = md.b.data?.deploymentId ?? md.b.data?.id;
    const ud = await req('POST', '/deployment/undeploy', { deploymentId }, FM);
    ok('UC-FM8', 'undeploy driver', ud.s === 200, 'status ' + ud.s + ' depId=' + deploymentId);
    await req('PATCH', `/ambulances/${ambId}`, { status: 'offline', is_active: 0 }, FM).catch(() => {}); // retire test unit
  } else { ['UC-FM5b', 'UC-FM6', 'UC-FM7', 'UC-FM8'].forEach(u => ok(u, 'skipped (no amb)', false)); }

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() {
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
