/**
 * Actor verification — REPORT ANALYST (UC-RA1..RA6). Read-only analytics, no ops power.
 *   node _test_uc_report_analyst.js [port]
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
  console.log('=== REPORT ANALYST use cases (UC-RA1..RA6) ===\n');
  const RA = await login('+256701000004', 'Ambulink@123'); // report_analyst, tenant 1
  ok('UC-RA1', 'login', !!RA);
  if (!RA) return done();

  // UC-RA2 — Dashboard & dispatch metrics
  ok('UC-RA2a', 'view dashboard', (await req('GET', '/reports/dashboard', null, RA)).s === 200);
  ok('UC-RA2b', 'view dispatch metrics', (await req('GET', '/reports/dispatch-metrics', null, RA)).s === 200);

  // UC-RA3 — Driver performance & earnings
  ok('UC-RA3a', 'view driver performance', (await req('GET', '/reports/driver-performance/5', null, RA)).s === 200);
  ok('UC-RA3b', 'view driver earnings', (await req('GET', '/reports/driver-earnings', null, RA)).s === 200);

  // UC-RA4 — SLA violations & fleet utilisation
  ok('UC-RA4a', 'view SLA violations', (await req('GET', '/reports/sla-violations', null, RA)).s === 200);
  ok('UC-RA4b', 'view fleet utilisation', (await req('GET', '/reports/fleet-utilization', null, RA)).s === 200);

  // UC-RA5 — Audit log
  ok('UC-RA5', 'view audit log', (await req('GET', '/reports/audit-log?limit=5', null, RA)).s === 200);

  // UC-RA6 — (Negative) cannot perform operations
  ok('UC-RA6a', 'CANNOT raise emergency (403)', (await req('POST', '/requests/emergency', { scene_lat: 0.34, scene_lng: 32.58, emergency_type: 'general' }, RA)).s === 403);
  ok('UC-RA6b', 'CANNOT create ambulance (403)', (await req('POST', '/ambulances', { plate_number: 'X' }, RA)).s === 403);
  ok('UC-RA6c', 'CANNOT view approval queue (403)', (await req('GET', '/requests/approvals/pending', null, RA)).s === 403);
  ok('UC-RA6d', 'CANNOT create staff (403)', (await req('POST', '/users/staff', { fullName: 'X', phone: '+256700000001', password: 'Password123!', role: 'driver' }, RA)).s === 403);

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() {
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
