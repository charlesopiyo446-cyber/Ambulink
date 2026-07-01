/**
 * Actor verification — HOSPITAL SYSADMIN (UC-HS1..HS3, UC-HS-AV1/AV2).
 * Sysadmin-specific powers beyond Hospital Admin (which is covered separately).
 *   node _test_uc_hospital_sysadmin.js [port]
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

(async () => {
  console.log('=== HOSPITAL SYSADMIN use cases (UC-HS1..HS3, AV1/AV2) ===\n');
  const SYS = await login('+256771000002');  // hospital_sysadmin, tenant 1
  const HA = await login('+256771000001');   // hospital_admin, tenant 1 (for negative boundary)
  ok('UC-HS0', 'sysadmin login', !!SYS);
  if (!SYS) return done();
  const me = await req('GET', '/users/me', null, SYS);
  const tenantId = Number((me.b.data?.user ?? me.b.data)?.tenantId ?? (me.b.data?.user ?? me.b.data)?.tenant_id);
  ok('UC-HS0b', 'role is hospital_sysadmin', (me.b.data?.user ?? me.b.data)?.role === 'hospital_sysadmin', 'tenant ' + tenantId);

  // UC-HS1 — View Audit Log
  const al = await req('GET', '/reports/audit-log?limit=5', null, SYS);
  ok('UC-HS1', 'view tenant audit log', al.s === 200 && Array.isArray(al.b.data?.logs));

  // UC-HS1 boundary — a plain hospital_admin must NOT read the audit log
  const alDeny = await req('GET', '/reports/audit-log?limit=5', null, HA);
  ok('UC-HS1neg', 'hospital_admin CANNOT read audit log (403)', alDeny.s === 403, 'got ' + alDeny.s);

  // UC-HS2 — View Tenant Details (own tenant)
  const tD = await req('GET', '/tenants/' + tenantId, null, SYS);
  ok('UC-HS2', 'view own tenant details + rate card', tD.s === 200, 'status ' + tD.s);

  // UC-HS-AV1 / AV2 — Set minimum availability floors (own tenant)
  const pol = await req('PATCH', '/tenants/availability-policy', { min_available_ambulances: 1, min_available_admins: 1 }, SYS);
  ok('UC-HS-AV1/AV2', 'set min-availability floors (own tenant)', pol.s === 200, 'status ' + pol.s);
  const av = await req('GET', '/tenants/availability', null, SYS);
  ok('UC-HS-AV3', 'read live availability snapshot', av.s === 200, 'status ' + av.s);

  // UC-HS3 — Issue Payment Refunds (authorization). Bogus hold → not-found/no-op, but
  // must pass RBAC (NOT 403/401). Proves the refund capability is granted to sysadmin.
  const rf = await req('POST', '/payments/refund', { holdId: 'nonexistent-hold', requestId: 999999, reason: 'uc-test' }, SYS);
  ok('UC-HS3', 'authorized to issue refunds (not 403)', rf.s !== 403 && rf.s !== 401, 'status ' + rf.s);

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() {
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
