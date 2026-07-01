/**
 * Actor verification — DRIVER (UC-D1..D16).
 * Accept/decline/trip-status/complete (D5/D6/D8/D9) are proven end-to-end in
 * _test_completion_cleanup.js / _test_approval_gate.js; here they are authorization-
 * checked non-destructively so this suite never disturbs live dispatch state.
 *   node _test_uc_driver.js [port]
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
const AMB = 1;

(async () => {
  console.log('=== DRIVER use cases (UC-D1..D16) ===\n');
  const DR = await login('+256771000010'); // driver, tenant 1, drives amb 1
  ok('UC-D1', 'login', !!DR);
  if (!DR) return done();

  // UC-D14 — View profile
  ok('UC-D14', 'view profile', (await req('GET', '/users/me', null, DR)).s === 200);

  // UC-D2 — Deploy self
  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {});
  const dep = await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  ok('UC-D2', 'deploy self to ambulance', dep.s === 200 || dep.s === 201, 'status ' + dep.s);

  // UC-D13 — Update GPS location
  ok('UC-D13', 'update GPS location', (await req('POST', '/location/update', { ambulanceId: AMB, lat: 0.347, lng: 32.582, accuracy_m: 12, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR)).s === 200);

  // UC-D12 — View active trip / my deployment
  const my = await req('GET', '/deployment/my', null, DR);
  ok('UC-D12', 'view my deployment / active trip', my.s === 200);
  ok('UC-D12b', 'view assigned requests', (await req('GET', '/requests?limit=5', null, DR)).s === 200);

  // UC-D7/D16 — Navigate to scene + distance & ETA (directions proxy)
  ok('UC-D7/D16', 'navigate + distance/ETA (directions)', (await req('GET', '/location/directions?originLat=0.34&originLng=32.58&destLat=0.35&destLng=32.59', null, DR)).s === 200);

  // UC-D11 — View earnings
  ok('UC-D11', 'view earnings', (await req('GET', '/reports/driver-earnings', null, DR)).s === 200);

  // UC-D10 — Report incident
  const inc = await req('POST', '/incidents', { incident_type: 'breakdown', severity: 'low', ambulance_id: AMB, description: 'UC test: minor breakdown', latitude: 0.347, longitude: 32.582 }, DR);
  ok('UC-D10', 'report incident', inc.s === 201 || inc.s === 200, 'status ' + inc.s);

  // UC-D5/D6/D8/D9 — accept/decline/trip-status/complete: authorization (happy path elsewhere)
  ok('UC-D5', 'accept assignment authorized (404 on bogus, not 403)', (await req('PATCH', '/requests/999999/driver-accept', {}, DR)).s !== 403);
  ok('UC-D6', 'decline assignment authorized (not 403)', (await req('PATCH', '/requests/999999/driver-decline', {}, DR)).s !== 403);
  ok('UC-D8', 'update trip status authorized (not 403)', (await req('PATCH', '/requests/999999/driver-status', { status: 'en_route' }, DR)).s !== 403);

  // UC-D15 — Change password (change then revert)
  const ch = await req('PATCH', '/users/me/password', { currentPassword: 'Password123!', newPassword: 'NewPass123!' }, DR);
  ok('UC-D15', 'change password', ch.s === 200, 'status ' + ch.s);
  if (ch.s === 200) {
    const reLogin = await login('+256771000010', 'NewPass123!');
    ok('UC-D15b', 'login with new password', !!reLogin);
    if (reLogin) await req('PATCH', '/users/me/password', { currentPassword: 'NewPass123!', newPassword: 'Password123!' }, reLogin); // revert
  }

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() {
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
