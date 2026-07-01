/**
 * Actor verification — SUPER ADMIN (UC-SA1 .. UC-SA11).
 * Exercises every super-admin use case end-to-end against the live API.
 *   node _test_uc_superadmin.js [port]
 */
const http = require('http');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (uc, n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${uc}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };

function req(method, path, body, token, headers) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), ...(headers || {}) },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ s: res.statusCode, b: JSON.parse(d) }); } catch { resolve({ s: res.statusCode, b: d }); } }); });
    if (data) r.write(data); r.end();
  });
}
const login = async (phone, pw = 'Password123!') => (await req('POST', '/auth/login', { phone, password: pw })).b.data?.accessToken;
const rnd = Math.floor(Math.random() * 1000000);
const phoneN = (prefix, n) => prefix + String(n).padStart(9 - prefix.length + 4, '0').slice(0, 13 - prefix.length);

(async () => {
  console.log('=== SUPER ADMIN use cases (UC-SA1..SA11) ===\n');
  const SA = await login('+256700000001');
  ok('UC-SA0', 'super_admin login', !!SA);
  if (!SA) return done();

  // UC-SA1 — Create Tenant
  const cT = await req('POST', '/tenants', {
    name: `UC Hospital ${rnd}`, type: 'hospital', district: 'Gulu', region: 'Northern',
    contact_phone: '+256770' + String(rnd).padStart(6, '0').slice(0, 6), contact_email: `uc${rnd}@x.ug`,
  }, SA);
  const tenantId = cT.b.data?.id;
  ok('UC-SA1', 'create tenant', cT.s === 201 && !!tenantId, 'status ' + cT.s);

  // UC-SA4 — View All Tenants
  const lT = await req('GET', '/tenants', null, SA);
  const tenantList = lT.b.data?.tenants ?? lT.b.data;
  ok('UC-SA4', 'list all tenants', lT.s === 200 && Array.isArray(tenantList) && tenantList.length > 0, 'count ' + (tenantList?.length));

  // UC-SA2 — Update Tenant
  const uT = await req('PATCH', '/tenants/' + tenantId, { coverage_radius_km: 25, region: 'Northern' }, SA);
  ok('UC-SA2', 'update tenant', uT.s === 200, 'status ' + uT.s);

  // UC-SA7 — Create Any Staff Account (for any tenant)
  const sysPhone = '+25675' + String(rnd).padStart(7, '0').slice(0, 7);
  const cSys = await req('POST', '/users/staff', { fullName: `UC Sys ${rnd}`, phone: sysPhone, password: 'Password123!', role: 'hospital_sysadmin', tenantId }, SA);
  const sysId = cSys.b.data?.id ?? cSys.b.data?.user?.id;
  ok('UC-SA7', 'create any staff (sysadmin in new tenant)', cSys.s === 201, 'status ' + cSys.s);

  const drvPhone = '+25674' + String(rnd).padStart(7, '0').slice(0, 7);
  const cDrv = await req('POST', '/users/staff', { fullName: `UC Drv ${rnd}`, phone: drvPhone, password: 'Password123!', role: 'driver', tenantId }, SA);
  const drvId = cDrv.b.data?.userId ?? cDrv.b.data?.id;
  ok('UC-SA7b', 'create any staff (driver in new tenant)', cDrv.s === 201, 'status ' + cDrv.s);

  // UC-SA8 — Reset Any User's Password
  let rP = { s: 0 };
  if (drvId) {
    rP = await req('PATCH', `/users/${drvId}/reset-password`, { newPassword: 'NewPass123!' }, SA);
    ok('UC-SA8', 'reset any password', rP.s === 200, 'status ' + rP.s);
    const reLogin = await login(drvPhone, 'NewPass123!');
    ok('UC-SA8b', 'user can log in with reset password', !!reLogin);
  } else ok('UC-SA8', 'reset any password', false, 'no driver id');

  // UC-SA9 — Delete Any Ambulance (create one in the new tenant, then delete it)
  const cAmb = await req('POST', '/ambulances', { plate_number: `UC-${rnd}`, model: 'Test', tenant_id: tenantId }, SA);
  const ambId = cAmb.b.data?.id ?? cAmb.b.data?.ambulance?.id;
  ok('UC-SA9a', 'create ambulance in any tenant', cAmb.s === 201 && !!ambId, 'status ' + cAmb.s);
  if (ambId) {
    const dAmb = await req('DELETE', '/ambulances/' + ambId, null, SA);
    ok('UC-SA9', 'delete any ambulance', dAmb.s === 200, 'status ' + dAmb.s);
  } else ok('UC-SA9', 'delete any ambulance', false, 'no ambulance id');

  // UC-SA5 — Cross-Tenant Fleet Overview
  const fo = await req('GET', '/deployment/fleet-overview', null, SA);
  ok('UC-SA5', 'cross-tenant fleet overview', fo.s === 200, 'status ' + fo.s);

  // UC-SA6 — Platform-Wide Audit Log
  const al = await req('GET', '/reports/audit-log?limit=5', null, SA);
  const logs = al.b.data?.logs;
  ok('UC-SA6', 'platform-wide audit log', al.s === 200 && Array.isArray(logs));

  // UC-SA10 — Switch Tenant Context (X-Act-As-Tenant) → that tenant's fleet map
  const ctx = await req('GET', '/location/fleet', null, SA, { 'X-Act-As-Tenant': String(tenantId) });
  ok('UC-SA10', 'switch tenant context (act-as header → scoped fleet)', ctx.s === 200, 'status ' + ctx.s);

  // UC-SA11 — Override Any Tenant Floor Policy
  const pol = await req('PATCH', '/tenants/availability-policy', { tenantId, min_available_ambulances: 1, min_available_admins: 1 }, SA);
  ok('UC-SA11', 'override any tenant availability floor', pol.s === 200, 'status ' + pol.s);

  // UC-SA3 — Deactivate Tenant (do this last; it suspends the tenant)
  const dT = await req('DELETE', '/tenants/' + tenantId, null, SA);
  ok('UC-SA3', 'deactivate tenant', dT.s === 200, 'status ' + dT.s);

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() {
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
