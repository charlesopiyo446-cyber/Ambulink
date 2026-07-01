/**
 * Change Set B — Tenant billing policy (free vs paid).
 * Validates that a tenant whose policy is 'free' bills nothing on a non-emergency
 * booking (no fare, no MoMo hold), a 'paid' tenant still estimates a fare, and the
 * policy is settable and exposed on the tenant API.
 */
const http = require('http');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };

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
const login = async (phone, pw = 'Password123!') => (await req('POST', '/auth/login', { phone, password: pw })).body.data?.accessToken;

(async () => {
  console.log('=== Change Set B: tenant billing policy ===\n');
  const SA = await login('+256700000001');
  const CL = await login('+256771000020');
  ok('super_admin + client login', !!SA && !!CL);
  if (!SA || !CL) return done();

  const rnd = Math.floor(Math.random() * 1e6);

  // 1. Create a FREE tenant.
  const freeRes = await req('POST', '/tenants', {
    name: `FreeCare ${rnd}`, type: 'independent', district: 'Gulu',
    contact_phone: '+256772' + String(rnd).padStart(6, '0'),
    service_billing_policy: 'free',
  }, SA);
  ok('create free tenant (201)', freeRes.status === 201, 'got ' + freeRes.status);
  const freeTenantId = freeRes.body?.data?.id;

  // 2. Create a PAID tenant with a rate card.
  const paidRes = await req('POST', '/tenants', {
    name: `PaidCare ${rnd}`, type: 'independent', district: 'Gulu',
    contact_phone: '+256773' + String(rnd).padStart(6, '0'),
    service_billing_policy: 'paid',
    rate_card: JSON.stringify({ base_fare: 30000, per_km: 1500, waiting_charge_per_min: 400 }),
  }, SA);
  ok('create paid tenant (201)', paidRes.status === 201, 'got ' + paidRes.status);
  const paidTenantId = paidRes.body?.data?.id;

  // 3. Policy is exposed on GET /tenants/:id  (B-test-4)
  const getFree = await req('GET', `/tenants/${freeTenantId}`, null, SA);
  ok('GET tenant returns service_billing_policy=free',
    getFree.body?.data?.service_billing_policy === 'free',
    JSON.stringify(getFree.body?.data?.service_billing_policy));

  // 4. Booking to the FREE tenant → no fare, no payment  (B-test-1)
  const freeBooking = await req('POST', '/requests/non-emergency', {
    scene_lat: 0.347, scene_lng: 32.582,
    destination_lat: 0.36, destination_lng: 32.60, destination_address: 'Gulu Hospital',
    preferred_tenant_id: freeTenantId, payment_method: 'momo', // client says momo, policy overrides
  }, CL);
  ok('free booking created (201)', freeBooking.status === 201, 'got ' + freeBooking.status + ' ' + JSON.stringify(freeBooking.body?.error || ''));
  ok('free booking fare == 0', freeBooking.body?.data?.fare === 0, 'fare=' + freeBooking.body?.data?.fare);
  ok('free booking free flag true', freeBooking.body?.data?.free === true);
  ok('free booking payment_method coerced to none', freeBooking.body?.data?.payment_method === 'none', String(freeBooking.body?.data?.payment_method));

  // 5. Booking to the PAID tenant → fare estimated  (B-test-2)
  const paidBooking = await req('POST', '/requests/non-emergency', {
    scene_lat: 0.347, scene_lng: 32.582,
    destination_lat: 0.36, destination_lng: 32.60, destination_address: 'Gulu Hospital',
    preferred_tenant_id: paidTenantId, payment_method: 'cash',
  }, CL);
  ok('paid booking created (201)', paidBooking.status === 201, 'got ' + paidBooking.status);
  ok('paid booking fare > 0', Number(paidBooking.body?.data?.fare) > 0, 'fare=' + paidBooking.body?.data?.fare);
  ok('paid booking not free', paidBooking.body?.data?.free === false);

  // 6. Flip paid→free, subsequent booking becomes free  (B-test-5)
  const upd = await req('PATCH', `/tenants/${paidTenantId}`, { service_billing_policy: 'free' }, SA);
  ok('update tenant policy paid→free (200)', upd.status === 200, 'got ' + upd.status);
  const afterFlip = await req('POST', '/requests/non-emergency', {
    scene_lat: 0.347, scene_lng: 32.582, destination_address: 'Somewhere',
    preferred_tenant_id: paidTenantId, payment_method: 'cash',
  }, CL);
  ok('booking after flip is free (fare 0)', afterFlip.body?.data?.fare === 0 && afterFlip.body?.data?.free === true,
    'fare=' + afterFlip.body?.data?.fare);

  done();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed  ${fail} failed ===`); process.exit(fail ? 1 : 0); }
