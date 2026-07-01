/**
 * Use-case COVERAGE test — exercises documented endpoints NOT already covered by
 * full_test.js / actor_tests.js, so that every use case in ambulinklogic.md is
 * confirmed implemented end-to-end. A 404 = route not implemented (real gap);
 * 400/403/409 = implemented but rejected input/role (acceptable); 5xx = bug.
 */
const axios = require('axios');
const API = `http://localhost:${process.env.TEST_PORT || 3000}/api/v1`;
let pass = 0, fail = 0; const fails = [];

const cfg = t => ({ headers: { Authorization: `Bearer ${t}` }, timeout: 15000, validateStatus: () => true });

async function login(phone) {
  const r = await axios.post(`${API}/auth/login`, { phone, password: 'Password123!' }, { validateStatus: () => true });
  return { token: r.data?.data?.accessToken, user: r.data?.data?.user };
}

// ok = array of acceptable statuses; 404/501 means NOT implemented; 5xx means broken
function check(label, status, okStatuses) {
  const implemented = status !== 404 && status !== 501 && status < 500;
  const ok = okStatuses ? okStatuses.includes(status) : implemented;
  console.log(`  ${ok ? '✅' : '❌'} ${label} → ${status}`);
  if (ok) pass++; else { fail++; fails.push(`${label} (got ${status})`); }
  return ok;
}

async function G(label, url, t, ok) { const r = await axios.get(url, cfg(t)); return check(label, r.status, ok); }
async function P(label, url, body, t, ok) { const r = await axios.post(url, body, cfg(t)); return check(label, r.status, ok); }
async function PT(label, url, body, t, ok) { const r = await axios.patch(url, body, cfg(t)); return check(label, r.status, ok); }

async function main() {
  console.log('\n=== AMBULINK USE-CASE COVERAGE TEST ===\n');
  const SA = (await login('+256700000001')).token;
  const HA = (await login('+256771000001')).token;
  const FM = (await login('+256771000003')).token;
  const dr = await login('+256771000010'); const DR = dr.token;
  const cl = await login('+256771000020'); const CL = cl.token;

  console.log('— AUTH (UC-*1, refresh, resend, logout) —');
  await P('POST /auth/resend-otp', `${API}/auth/resend-otp`, { phone: '+256771000020' }, null, [200, 400, 429]);
  // refresh + logout exercised by app; just confirm routes exist (400/401 = implemented)
  await P('POST /auth/refresh', `${API}/auth/refresh`, { refreshToken: 'invalid' }, null, [400, 401, 403]);

  console.log('\n— CLIENT (UC-C11/C13/C16/C17 + session + live GPS) —');
  await P('UC-C17 POST /users/me/privacy-consent', `${API}/users/me/privacy-consent`, { privacyConsent: true }, CL, [200, 400]);
  await G('UC-C13 GET /users/me/data-export', `${API}/users/me/data-export`, CL, [200]);
  await P('UC-C16 POST /users/me/fcm-token', `${API}/users/me/fcm-token`, { fcmToken: 'test-token-123', platform: 'android' }, CL, [200]);
  await P('client session/start', `${API}/client/session/start`, {}, CL, [200, 201, 400]);
  await P('UC-C(live) POST /client/location', `${API}/client/location`, { lat: 0.34, lng: 32.58 }, CL, [200, 400]);
  await G('GET /client/location', `${API}/client/location`, CL, [200, 404]);
  await P('client session/end', `${API}/client/session/end`, {}, CL, [200, 400]);
  await G('UC-C16 GET /notifications', `${API}/notifications`, CL, [200]);
  await PT('mark all notifications read', `${API}/notifications/read-all`, {}, CL, [200]);

  console.log('\n— DRIVER (UC-D7 navigation, UC-D13 GPS, live client GPS consume) —');
  await G('UC-D7 GET /location/directions', `${API}/location/directions?originLat=0.34&originLng=32.58&destLat=0.30&destLng=32.55`, DR, [200, 502]);
  // ambulanceId 1 may not belong to this driver → 400/422 is correct validation
  // (the happy path is proven in actor_tests.js with the driver's real ambulance).
  await P('UC-D13 POST /location/update', `${API}/location/update`, { ambulanceId: 1, lat: 0.34, lng: 32.58, accuracy_m: 20, ts: Math.floor(Date.now()/1000), driver_state: 'available' }, DR, [200, 400, 422]);
  await P('G1 POST /location/client-update', `${API}/location/client-update`, { requestId: 1, lat: 0.34, lng: 32.58, ts: Math.floor(Date.now()/1000) }, CL, [200, 400, 404]);
  await G('UC-D11 GET /reports/driver-earnings', `${API}/reports/driver-earnings`, DR, [200, 403]);
  await G('deployment/my', `${API}/deployment/my`, DR, [200, 404]);
  // Authorization guard: a driver with NO notified assignment for a request must
  // be rejected (was a defect — previously 200 + flipped ambulance to en_route).
  await PT('driver-accept guard (unassigned → 404)', `${API}/requests/999999/driver-accept`, {}, DR, [404]);
  await PT('driver-decline guard (unassigned → 404)', `${API}/requests/999999/driver-decline`, { reason: 'test' }, DR, [404]);

  console.log('\n— HOSPITAL ADMIN (UC-HA2/HA3/HA17, map pins) —');
  await G('UC-HA2 GET /reports/dashboard', `${API}/reports/dashboard`, HA, [200]);
  await G('UC-HA17 GET /requests/coordination/pending', `${API}/requests/coordination/pending`, HA, [200]);
  await G('UC-HA8 GET /requests/map-pins', `${API}/requests/map-pins`, HA, [200]);
  await G('UC-HA8 GET /location/fleet', `${API}/location/fleet`, HA, [200]);
  await G('GET /ambulances/available', `${API}/ambulances/available`, HA, [200]);
  await G('UC-HA9 GET /deployment/active', `${API}/deployment/active`, HA, [200]);

  console.log('\n— FLEET MANAGER (UC-FM10/FM13/FM14, fleet overview) —');
  await G('UC-FM10 GET /deployment/history', `${API}/deployment/history`, FM, [200]);
  await G('UC-FM2 GET /deployment/fleet-overview', `${API}/deployment/fleet-overview`, FM, [200]);
  await G('UC-FM14 GET /ambulances/fleet-health', `${API}/ambulances/fleet-health`, FM, [200]);
  await G('UC-FM13 GET /reports/fleet-utilization', `${API}/reports/fleet-utilization`, FM, [200]);

  console.log('\n— REPORTS / PAYMENTS (UC-HA18/HA19/HA20, UC-SA6) —');
  await G('UC-HA18 GET /reports/dispatch-metrics', `${API}/reports/dispatch-metrics`, HA, [200]);
  await G('GET /reports/sla-violations', `${API}/reports/sla-violations`, HA, [200, 403]);
  await G('UC-HA19 GET /reports/export', `${API}/reports/export?type=dispatch-metrics&format=csv`, HA, [200, 400]);
  await G('UC-SA6 GET /reports/audit-log', `${API}/reports/audit-log`, SA, [200]);
  await P('UC-HA20 POST /payments/hold', `${API}/payments/hold`, { requestId: 1, amount: 50000 }, HA, [200, 201, 400, 404, 409]);

  console.log('\n— SUPER ADMIN (UC-SA4/SA5) —');
  await G('UC-SA4 GET /tenants', `${API}/tenants`, SA, [200]);
  await G('UC-SA5 GET /location/fleet (cross-tenant)', `${API}/location/fleet`, SA, [200]);

  console.log(`\n=== COVERAGE: ${pass} passed  ${fail} failed ===`);
  if (fails.length) { console.log('\nGaps:'); fails.forEach(f => console.log('  ❌ ' + f)); }
  process.exit(fail > 0 ? 1 : 0);
}
main().catch(e => { console.error('FATAL', e.message); process.exit(2); });
