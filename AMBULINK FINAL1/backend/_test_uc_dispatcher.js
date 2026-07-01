/**
 * Actor verification — DISPATCHER (UC-DP1..DP5). Call-centre request origination role,
 * scoped like a client (no fleet/approval/report powers).
 *   node _test_uc_dispatcher.js [port]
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
const login = async (phone, pw) => (await req('POST', '/auth/login', { phone, password: pw })).b.data?.accessToken;

(async () => {
  console.log('=== DISPATCHER use cases (UC-DP1..DP5) ===\n');
  const DP = await login('+256701000003', 'Ambulink@123'); // dispatcher, tenant 1
  ok('UC-DP1', 'login', !!DP);
  if (!DP) return done();

  // UC-DP2 — Raise request on behalf of caller (non-emergency; no live dispatch disturbance)
  const raise = await req('POST', '/requests/non-emergency', {
    scene_lat: 0.347, scene_lng: 32.582, destination_address: 'Mulago Hospital',
    contact_phone: '+256700111222', notes: 'On behalf of caller: chest pain, sent by dispatcher',
    payment_method: 'none',
  }, DP);
  const reqId = raise.b.data?.requestId;
  ok('UC-DP2', 'raise request on behalf of caller', raise.s === 201 && !!reqId, 'status ' + raise.s);

  // UC-DP3 — Track raised requests
  ok('UC-DP3a', 'list raised requests', (await req('GET', '/requests?limit=5', null, DP)).s === 200);
  if (reqId) ok('UC-DP3b', 'view raised request details', (await req('GET', '/requests/' + reqId, null, DP)).s === 200);

  // UC-DP4 — Cancel a raised request
  if (reqId) ok('UC-DP4', 'cancel a raised request', (await req('PATCH', `/requests/${reqId}/cancel`, { reason: 'caller resolved' }, DP)).s === 200);
  else ok('UC-DP4', 'cancel a raised request', false);

  // UC-DP5 — Manage profile
  ok('UC-DP5a', 'view profile', (await req('GET', '/users/me', null, DP)).s === 200);
  ok('UC-DP5b', 'update own profile', (await req('PATCH', '/users/me', { fullName: 'Dispatcher One' }, DP)).s === 200);

  // ---- Negative boundaries: dispatcher has NO fleet/approval/report powers ----
  ok('UC-DP-neg1', 'CANNOT view reports dashboard (403)', (await req('GET', '/reports/dashboard', null, DP)).s === 403);
  ok('UC-DP-neg2', 'CANNOT view approval queue (403)', (await req('GET', '/requests/approvals/pending', null, DP)).s === 403);
  ok('UC-DP-neg3', 'CANNOT view active deployments (403)', (await req('GET', '/deployment/active', null, DP)).s === 403);
  ok('UC-DP-neg4', 'CANNOT create ambulances (403)', (await req('POST', '/ambulances', { plate_number: 'X' }, DP)).s === 403);

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() {
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
