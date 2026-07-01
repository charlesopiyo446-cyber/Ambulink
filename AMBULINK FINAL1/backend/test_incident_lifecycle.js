/**
 * Incident report lifecycle test — confirms the feature works 100% end to end:
 * create (driver) → get-by-id → list → status workflow (review → resolved) →
 * RBAC (driver cannot resolve) → validation (bad status, short description).
 */
const http = require('http');
let pass = 0, fail = 0;

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'localhost', port: 3000, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    };
    const r = http.request(opts, res => {
      let d = ''; res.on('data', c => d += c);
      res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } });
    });
    r.on('error', reject);
    if (postData) r.write(postData);
    r.end();
  });
}
function check(label, ok, extra = '') { console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${label}${extra ? '  — ' + extra : ''}`); ok ? pass++ : fail++; }
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body.data?.accessToken;

(async () => {
  console.log('=== Incident Report Lifecycle Test ===\n');
  const DR = await login('+256771000010');   // driver
  const FM = await login('+256771000003');   // fleet manager (FLEET_ADMIN can resolve)
  if (!DR || !FM) { console.log('ERROR: login failed'); process.exit(1); }

  // Discover an active ambulance in the tenant (FM lists their fleet)
  const amb = await req('GET', '/ambulances', null, FM);
  const list = amb.body.data?.ambulances || amb.body.data || [];
  const active = list.find(a => a.is_active === 1 || a.is_active === true) || list[0];
  if (!active) { console.log('ERROR: no ambulance found to attach incident'); process.exit(1); }
  const AMB = active.id;
  console.log(`Using ambulance id=${AMB}\n`);

  // 1. Create
  const created = await req('POST', '/incidents', {
    ambulance_id: AMB, incident_type: 'breakdown', severity: 'high',
    description: 'Engine overheated on the highway and the vehicle stalled completely.',
  }, DR);
  const incId = created.body.data?.id;
  check('Driver creates incident → 201', created.status === 201 && !!incId, `status=${created.status} id=${incId}`);

  // 2. Validation — description too short
  const short = await req('POST', '/incidents', { ambulance_id: AMB, incident_type: 'breakdown', description: 'too short' }, DR);
  check('Short description rejected → 400', short.status === 400, `status=${short.status}`);

  // 3. Get by id
  const got = await req('GET', `/incidents/${incId}`, null, FM);
  check('Fleet gets incident by id → 200', got.status === 200 && got.body.data?.id === incId);
  check('Incident carries driver_name + ambulance_plate', !!got.body.data?.driver_name && !!got.body.data?.ambulance_plate);

  // 4. List (driver sees own)
  const listed = await req('GET', '/incidents', null, DR);
  check('Driver lists own incidents → 200', listed.status === 200 && Array.isArray(listed.body.data?.incidents));

  // 5. RBAC — driver cannot resolve
  const drResolve = await req('PATCH', `/incidents/${incId}/status`, { resolution_status: 'resolved' }, DR);
  check('Driver cannot update status → 403', drResolve.status === 403, `status=${drResolve.status}`);

  // 6. Invalid status value
  const badStatus = await req('PATCH', `/incidents/${incId}/status`, { resolution_status: 'banana' }, FM);
  check('Invalid status value rejected → 400', badStatus.status === 400, `status=${badStatus.status}`);

  // 7. Fleet moves to under_review then resolved
  const review = await req('PATCH', `/incidents/${incId}/status`, { resolution_status: 'under_review' }, FM);
  check('Fleet → under_review → 200', review.status === 200 && review.body.data?.resolution_status === 'under_review');

  const resolved = await req('PATCH', `/incidents/${incId}/status`, { resolution_status: 'resolved', resolution_notes: 'Towed and repaired.' }, FM);
  check('Fleet → resolved (sets resolved_at) → 200', resolved.status === 200 && resolved.body.data?.resolution_status === 'resolved' && !!resolved.body.data?.resolved_at);

  console.log(`\n=== ${pass} passed  ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
})();
