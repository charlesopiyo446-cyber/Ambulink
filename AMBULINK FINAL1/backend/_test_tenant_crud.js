// Proves the FULL tenant create/edit lifecycle the web & mobile forms now send:
//   - create with every field (region, contact_email, dpo_email, rate_card JSON string)
//   - list returns it
//   - get returns the stored rate_card
//   - patch (edit) updates fields incl. rate_card
//   - deactivate (soft delete) hides it from the active list
//   - duplicate name+district is rejected (409)
//   - non-super-admin is forbidden (403)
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

  // 1. create with the full field set (mirrors web/mobile buildPayload)
  const name = `CRUD Hospital ${rnd}`;
  const district = 'Lira';
  const createBody = {
    name, type: 'hospital', district, region: 'Northern Uganda',
    contact_phone: '+256772' + String(rnd).padStart(6, '0'),
    contact_email: `crud${rnd}@x.ug`,
    dpo_email: `dpo${rnd}@x.ug`,
    coverage_radius_km: 42,
    rate_card: JSON.stringify({ base_fare: 50000, per_km: 2000, waiting_charge_per_min: 500 }),
  };
  const cRes = await req('POST', '/tenants', createBody, SA);
  const id = cRes.b.data?.id;
  check('create with all fields (201)', cRes.s === 201 && id);

  // 2. list includes it
  const list = await req('GET', '/tenants?limit=100', null, SA);
  check('new tenant appears in list', (list.b.data?.tenants || []).some(t => t.id === id));

  // 3. get returns stored rate_card + contact_email + dpo_email
  const g = await req('GET', '/tenants/' + id, null, SA);
  const t = g.b.data || {};
  let rc = {}; try { rc = typeof t.rate_card === 'string' ? JSON.parse(t.rate_card) : (t.rate_card || {}); } catch {}
  check('stored contact_email', t.contact_email === `crud${rnd}@x.ug`);
  check('stored dpo_email', t.dpo_email === `dpo${rnd}@x.ug`);
  check('stored rate_card base_fare', Number(rc.base_fare) === 50000);

  // 3b. duplicate name+district rejected (checked BEFORE the rename below frees the name)
  const dup = await req('POST', '/tenants', { name, type: 'hospital', district, contact_phone: '+256779000000' }, SA);
  check('duplicate name+district rejected (409)', dup.s === 409);

  // 4. edit (PATCH) — update name + rate_card
  const newName = `CRUD Hospital ${rnd} Renamed`;
  const pRes = await req('PATCH', '/tenants/' + id, {
    name: newName,
    contact_phone: '+256773' + String(rnd).padStart(6, '0'),
    rate_card: JSON.stringify({ base_fare: 60000, per_km: 2500, waiting_charge_per_min: 600 }),
  }, SA);
  check('edit tenant (200)', pRes.s === 200);
  const g2 = await req('GET', '/tenants/' + id, null, SA);
  let rc2 = {}; try { rc2 = typeof g2.b.data?.rate_card === 'string' ? JSON.parse(g2.b.data.rate_card) : (g2.b.data?.rate_card || {}); } catch {}
  check('edit persisted name', g2.b.data?.name === newName);
  check('edit persisted rate_card', Number(rc2.base_fare) === 60000);

  // 6. minimal create (only required fields) still works
  const minRes = await req('POST', '/tenants', { name: `Min ${rnd}`, type: 'independent', district: 'Arua', contact_phone: '+256778' + String(rnd).padStart(6, '0') }, SA);
  check('minimal create (201)', minRes.s === 201);

  // 7. deactivate hides from active list
  const dRes = await req('DELETE', '/tenants/' + id, null, SA);
  check('deactivate (200)', dRes.s === 200);
  const list2 = await req('GET', '/tenants?limit=100', null, SA);
  check('deactivated tenant hidden from list', !(list2.b.data?.tenants || []).some(x => x.id === id));

  // 8. non-super-admin forbidden
  const CLIENT = await login('+256700000010').catch(() => null);
  if (CLIENT) {
    const deny = await req('POST', '/tenants', { name: 'Nope', type: 'hospital', district: 'X', contact_phone: '+256770000000' }, CLIENT);
    check('non-super-admin create forbidden (403)', deny.s === 403);
  } else {
    console.log('SKIP: non-super-admin 403 (no client login)');
  }

  const passed = results.filter(Boolean).length;
  console.log('\n=== ' + passed + '/' + results.length + ' checks passed ===');
  process.exit(passed === results.length ? 0 : 1);
})();
