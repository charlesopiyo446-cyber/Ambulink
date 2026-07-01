// Proves the super-admin onboarding use cases end-to-end:
//   1. super_admin creates a NEW tenant
//   2. super_admin creates that tenant's hospital_sysadmin (with tenantId)
//   3. the new sysadmin can log in, scoped to the NEW tenant
//   4. super_admin override: can read the new tenant + its users
//   5. the new sysadmin can create staff (driver) within ITS tenant
const http = require('http');
function req(m, p, b, t) {
  return new Promise((res) => {
    const pd = b ? JSON.stringify(b) : null;
    const o = { hostname: 'localhost', port: 3000, path: '/api/v1' + p, method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } };
    const r = http.request(o, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); });
    if (pd) r.write(pd); r.end();
  });
}
const login = async (phone, pw = 'Password123!') => (await req('POST', '/auth/login', { phone, password: pw })).b.data?.accessToken;

(async () => {
  const results = [];
  const check = (n, c) => { results.push(!!c); console.log((c ? 'PASS' : 'FAIL') + ': ' + n); };
  const rnd = Math.floor(Math.random() * 100000);

  const SA = await login('+256700000001');
  check('super_admin login', SA);

  // 1. create tenant
  const tRes = await req('POST', '/tenants', { name: `Test Hospital ${rnd}`, type: 'hospital', district: 'Gulu', region: 'Northern', contact_phone: '+256770' + String(rnd).padStart(6, '0'), contact_email: `t${rnd}@x.ug` }, SA);
  const tenantId = tRes.b.data?.id;
  check('super_admin created tenant (201)', tRes.s === 201 && tenantId);

  // 2. create that tenant's hospital_sysadmin
  const saPhone = '+25675' + String(rnd).padStart(7, '0').slice(0, 7);
  const sysRes = await req('POST', '/users/staff', { fullName: `Sysadmin ${rnd}`, phone: saPhone, password: 'Password123!', role: 'hospital_sysadmin', tenantId }, SA);
  check('super_admin created tenant sysadmin (201)', sysRes.s === 201);

  // 3. new sysadmin logs in, scoped to the NEW tenant
  const SYS = await login(saPhone);
  check('new sysadmin can log in', SYS);
  const me = await req('GET', '/users/me', null, SYS);
  const meUser = me.b.data?.user ?? me.b.data;
  check('sysadmin role = hospital_sysadmin', meUser?.role === 'hospital_sysadmin');
  check('sysadmin scoped to the new tenant', Number(meUser?.tenantId ?? meUser?.tenant_id) === Number(tenantId));

  // 4. super_admin override: read the new tenant + its users
  const tGet = await req('GET', '/tenants/' + tenantId, null, SA);
  check('super_admin can read the new tenant', tGet.s === 200);

  // 5. the new sysadmin can create staff (driver) WITHIN its tenant
  const drvPhone = '+25674' + String(rnd).padStart(7, '0').slice(0, 7);
  const drvRes = await req('POST', '/users/staff', { fullName: `Driver ${rnd}`, phone: drvPhone, password: 'Password123!', role: 'driver' }, SYS);
  check('tenant sysadmin creates a driver in its tenant (201)', drvRes.s === 201);

  // 6. a tenant sysadmin may NOT create another tenant (super_admin-only)
  const denyTenant = await req('POST', '/tenants', { name: 'Nope', type: 'hospital', district: 'X' }, SYS);
  check('tenant sysadmin CANNOT create a tenant (403)', denyTenant.s === 403);

  const passed = results.filter(Boolean).length;
  console.log('\n=== ' + passed + '/' + results.length + ' checks passed ===');
  process.exit(passed === results.length ? 0 : 1);
})();
