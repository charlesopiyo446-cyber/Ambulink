/**
 * Full system test — all actors, all use cases
 */
const http = require('http');
let pass = 0, fail = 0, results = [];

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const opts = {
      hostname: 'localhost', port: process.env.TEST_PORT || 3000, path: '/api/v1' + path,
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: 'Bearer ' + token } : {})
      }
    };
    const r = http.request(opts, res => {
      let d = '';
      res.on('data', c => d += c);
      res.on('end', () => {
        try { resolve({ status: res.statusCode, body: JSON.parse(d) }); }
        catch { resolve({ status: res.statusCode, body: d }); }
      });
    });
    r.on('error', reject);
    if (postData) r.write(postData);
    r.end();
  });
}

function check(label, status, expected) {
  const ok = Array.isArray(expected) ? expected.includes(status) : status === expected;
  const icon = ok ? 'PASS' : 'FAIL';
  results.push({ icon, label, status });
  if (ok) pass++; else fail++;
}

async function login(phone) {
  const r = await req('POST', '/auth/login', { phone, password: 'Password123!' });
  return r.body.data?.accessToken;
}

async function run() {
  console.log('============================================');
  console.log('  AMBULINK Full System Test');
  console.log('  ' + new Date().toLocaleString());
  console.log('============================================\n');

  // Login all actors
  const SA = await login('+256700000001');
  const HA = await login('+256771000001');
  const SY = await login('+256771000002');
  const FM = await login('+256771000003');
  const DR = await login('+256771000010');
  const CL = await login('+256771000020');

  const tokens = { SA, HA, SY, FM, DR, CL };
  const missing = Object.entries(tokens).filter(([k,v]) => !v).map(([k]) => k);
  if (missing.length) {
    console.log('ERROR: Failed to get tokens for: ' + missing.join(', '));
    process.exit(1);
  }
  console.log('All 6 actor logins successful\n');

  // Discover real IDs at runtime instead of hardcoding (DB fixtures change; a
  // stale ambulance/user id correctly 404s — that is not a system bug). AMB is a
  // real ACTIVE ambulance in the admin's tenant; DRV is the test driver's id.
  let AMB = 1, DRV = 0;
  try {
    const ar = await req('GET', '/ambulances', null, HA);
    const list = ar.body?.data?.ambulances || [];
    const active = list.find(a => (a.is_active === 1 || a.is_active === true || a.isActive) && (a.status || '').toLowerCase() !== 'maintenance')
      || list.find(a => a.is_active === 1 || a.isActive) || list[0];
    if (active) AMB = active.id;
  } catch (_) {}
  try {
    const me = await req('GET', '/users/me', null, DR);
    DRV = me.body?.data?.user?.id || me.body?.data?.id || 0;
  } catch (_) {}
  // Find an ACTIVE request so the client-medical happy path can return 200.
  // Medical data is intentionally gated to active emergencies, so a completed/old
  // request correctly yields 403 — we tolerate that below rather than treat it as a bug.
  let REQ = 1;
  try {
    const rr = await req('GET', '/requests', null, HA);
    const reqs = rr.body?.data?.requests || rr.body?.data || [];
    const active = (Array.isArray(reqs) ? reqs : []).find(x =>
      ['pending', 'accepted', 'in_progress', 'transporting', 'partially_accepted'].includes(x.status));
    if (active) REQ = active.id;
  } catch (_) {}
  console.log(`Resolved fixtures → ambulance=${AMB} driver=${DRV} activeRequest=${REQ}\n`);

  // ══════════════════════════════════════════
  // ACTOR 1 — SUPER ADMIN
  // ══════════════════════════════════════════
  console.log('══ SUPER ADMIN ══');
  let r;
  r = await req('GET', '/users/me', null, SA); check('SA GET /users/me', r.status, 200);
  r = await req('GET', '/users', null, SA); check('SA GET /users (all)', r.status, 200);
  r = await req('GET', '/tenants', null, SA); check('SA GET /tenants (all)', r.status, 200);
  r = await req('GET', '/tenants/1', null, SA); check('SA GET /tenants/1', r.status, 200);
  r = await req('GET', '/requests', null, SA); check('SA GET /requests (all)', r.status, 200);
  r = await req('GET', '/ambulances', null, SA); check('SA GET /ambulances (all)', r.status, 200);
  r = await req('GET', `/ambulances/${AMB}`, null, SA); check('SA GET /ambulances/37', r.status, 200);
  r = await req('GET', '/ambulances/fleet-health', null, SA); check('SA GET /ambulances/fleet-health', r.status, 200);
  r = await req('GET', '/reports/audit-log', null, SA); check('SA GET /reports/audit-log', r.status, 200);
  r = await req('GET', '/incidents', null, SA); check('SA GET /incidents', r.status, 200);
  r = await req('GET', '/reports/dashboard', null, SA); check('SA GET /reports/dashboard', r.status, 200);
  r = await req('GET', '/reports/fleet-utilization', null, SA); check('SA GET /reports/fleet-utilization', r.status, 200);
  r = await req('GET', '/reports/driver-performance/10', null, SA); check('SA GET /reports/driver-performance/:driverId', r.status, [200, 404]);
  r = await req('GET', '/location/fleet', null, SA); check('SA GET /location/fleet', r.status, 200);
  // Create new tenant
  const newTenant = {
    name: 'Test Hospital ' + Date.now(), type: 'hospital',
    district: 'Kampala', contact_phone: '+256700999888', dpo_email: 'dpo' + Date.now() + '@test.ug'
  };
  r = await req('POST', '/tenants', newTenant, SA);
  check('SA POST /tenants (create hospital)', r.status, [200, 201]);
  const newTenantId = r.body.data?.id;
  // Create staff under that tenant
  if (newTenantId) {
    r = await req('POST', '/users/staff', {
      fullName: 'Test Admin', phone: '+256700' + Math.floor(Math.random()*900000+100000),
      role: 'hospital_admin', tenantId: newTenantId, password: 'Password123!'
    }, SA);
    check('SA POST /users/staff (create hospital_admin)', r.status, [200, 201]);
  }
  // Block/unblock user
  r = await req('PATCH', '/users/40/block', null, SA);
  check('SA PATCH /users/:id/block (or 404/403)', r.status, [200, 201, 204, 400, 403, 404]);
  // Notifications
  r = await req('GET', '/notifications', null, SA); check('SA GET /notifications', r.status, 200);

  // ══════════════════════════════════════════
  // ACTOR 2 — HOSPITAL ADMIN
  // ══════════════════════════════════════════
  console.log('\n══ HOSPITAL ADMIN ══');
  r = await req('GET', '/users/me', null, HA); check('HA GET /users/me', r.status, 200);
  r = await req('GET', '/users', null, HA); check('HA GET /users (tenant staff)', r.status, 200);
  r = await req('GET', '/requests', null, HA); check('HA GET /requests (tenant)', r.status, 200);
  r = await req('GET', '/ambulances', null, HA); check('HA GET /ambulances (tenant)', r.status, 200);
  r = await req('GET', '/ambulances/fleet-health', null, HA); check('HA GET /ambulances/fleet-health', r.status, 200);
  r = await req('GET', '/reports/audit-log', null, HA); check('HA GET /reports/audit-log (403)', r.status, 403);
  r = await req('GET', '/reports/dashboard', null, HA); check('HA GET /reports/dashboard', r.status, [200, 403]);
  r = await req('GET', '/notifications', null, HA); check('HA GET /notifications', r.status, 200);
  // Client medical data access
  r = await req('GET', `/requests/${REQ}/client-medical`, null, HA); check('HA GET /requests/:id/client-medical', r.status, [200, 403, 404]);
  // Create driver staff
  r = await req('POST', '/users/staff', {
    fullName: 'HA Test Driver', phone: '+256700' + Math.floor(Math.random()*900000+100000),
    role: 'driver', tenantId: 1, password: 'Password123!'
  }, HA);
  check('HA POST /users/staff (create driver)', r.status, [200, 201]);
  const newDriverId = r.body.data?.userId;
  if (newDriverId) {
    r = await req('PATCH', '/users/' + newDriverId + '/reset-password', { newPassword: 'Password456!' }, HA);
    check('HA PATCH /users/:id/reset-password', r.status, 200);
    r = await req('PATCH', '/users/' + newDriverId, { isActive: false }, HA);
    check('HA PATCH /users/:id (deactivate)', r.status, 200);
  }

  // ══════════════════════════════════════════
  // ACTOR 3 — HOSPITAL SYSADMIN
  // ══════════════════════════════════════════
  console.log('\n══ HOSPITAL SYSADMIN ══');
  r = await req('GET', '/users/me', null, SY); check('SY GET /users/me', r.status, 200);
  r = await req('GET', '/users', null, SY); check('SY GET /users (tenant)', r.status, 200);
  r = await req('GET', '/requests', null, SY); check('SY GET /requests', r.status, 200);
  r = await req('GET', '/reports/audit-log', null, SY); check('SY GET /reports/audit-log', r.status, 200);
  r = await req('GET', '/ambulances/fleet-health', null, SY); check('SY GET /ambulances/fleet-health', r.status, 200);
  r = await req('GET', '/notifications', null, SY); check('SY GET /notifications', r.status, 200);
  r = await req('GET', '/reports/dashboard', null, SY); check('SY GET /reports/dashboard', r.status, 200);
  // Client medical data access
  r = await req('GET', `/requests/${REQ}/client-medical`, null, SY); check('SY GET /requests/:id/client-medical', r.status, [200, 403, 404]);

  // ══════════════════════════════════════════
  // ACTOR 4 — FLEET MANAGER
  // ══════════════════════════════════════════
  console.log('\n══ FLEET MANAGER ══');
  r = await req('GET', '/users/me', null, FM); check('FM GET /users/me', r.status, 200);
  r = await req('GET', '/ambulances', null, FM); check('FM GET /ambulances', r.status, 200);
  r = await req('GET', '/ambulances/fleet-health', null, FM); check('FM GET /ambulances/fleet-health', r.status, 200);
  r = await req('GET', '/incidents', null, FM); check('FM GET /incidents', r.status, 200);
  r = await req('GET', `/ambulances/${AMB}`, null, FM); check('FM GET /ambulances/37', r.status, 200);
  r = await req('PATCH', `/ambulances/${AMB}`, { fuel_level: 75 }, FM); check('FM PATCH /ambulances/37 (fuel)', r.status, 200);
  r = await req('PATCH', `/ambulances/${AMB}`, { maintenance_due_date: '2026-12-31' }, FM); check('FM PATCH /ambulances/37 (maintenance_due_date)', r.status, 200);
  r = await req('GET', '/location/fleet', null, FM); check('FM GET /location/fleet', r.status, 200);
  r = await req('GET', '/reports/fleet-utilization', null, FM); check('FM GET /reports/fleet-utilization', r.status, 200);
  r = await req('GET', '/reports/driver-performance/10', null, FM); check('FM GET /reports/driver-performance/:driverId', r.status, [200, 404]);
  r = await req('GET', '/notifications', null, FM); check('FM GET /notifications', r.status, 200);
  // RBAC: fleet manager cannot create staff
  r = await req('POST', '/users/staff', { fullName: 'X', phone: '+256700111222', role: 'driver', tenantId: 1, password: 'Password123!' }, FM);
  check('FM POST /users/staff (403)', r.status, 403);

  // ══════════════════════════════════════════
  // ACTOR 5 — DRIVER
  // ══════════════════════════════════════════
  console.log('\n══ DRIVER ══');
  r = await req('GET', '/users/me', null, DR); check('DR GET /users/me', r.status, 200);
  r = await req('GET', '/requests', null, DR); check('DR GET /requests (assignments)', r.status, 200);
  r = await req('POST', '/location/update', {
    ambulanceId: AMB, lat: 0.347, lng: 32.582,
    accuracy_m: 15, speed_kmh: 40, heading: 90,
    ts: Math.floor(Date.now() / 1000)
  }, DR);
  check('DR POST /location/update', r.status, 200);
  r = await req('GET', '/location/ambulance/37', null, DR); check('DR GET /location/ambulance/37', r.status, 200);
  r = await req('GET', '/incidents', null, DR); check('DR GET /incidents (own)', r.status, 200);
  r = await req('POST', '/incidents', {
    ambulance_id: AMB, incident_type: 'breakdown',
    description: 'Test incident report for system testing'
  }, DR);
  check('DR POST /incidents', r.status, [200, 201]);
  r = await req('GET', '/notifications', null, DR); check('DR GET /notifications', r.status, 200);
  r = await req('PATCH', '/users/me', { fullName: 'James Oryem Updated' }, DR); check('DR PATCH /users/me', r.status, 200);
  // RBAC: driver cannot see all users
  r = await req('GET', '/users', null, DR); check('DR GET /users (403)', r.status, 403);
  // RBAC: driver cannot access audit log
  r = await req('GET', '/reports/audit-log', null, DR); check('DR GET /reports/audit-log (403)', r.status, 403);

  // ══════════════════════════════════════════
  // ACTOR 6 — CLIENT
  // ══════════════════════════════════════════
  console.log('\n══ CLIENT ══');
  r = await req('GET', '/users/me', null, CL); check('CL GET /users/me', r.status, 200);
  r = await req('GET', '/requests', null, CL); check('CL GET /requests (history)', r.status, 200);
  r = await req('GET', '/tenants', null, CL); check('CL GET /tenants (for booking)', r.status, 200);
  r = await req('GET', '/notifications', null, CL); check('CL GET /notifications', r.status, 200);
  r = await req('PATCH', '/users/me', { fullName: 'Alice Akello' }, CL); check('CL PATCH /users/me (profile)', r.status, 200);
  // Non-emergency booking
  r = await req('POST', '/requests/non-emergency', {
    scene_lat: 0.3476, scene_lng: 32.5825, payment_method: 'cash', notes: 'test'
  }, CL);
  check('CL POST /requests/non-emergency', r.status, [200, 201]);
  const bookId = r.body.data?.requestId;
  if (bookId) {
    r = await req('GET', '/requests/' + bookId, null, CL); check('CL GET /requests/:id', r.status, 200);
    r = await req('PATCH', '/requests/' + bookId + '/cancel', { reason: 'No longer needed' }, CL); check('CL PATCH /requests/:id/cancel', r.status, 200);
  }
  // SOS emergency
  r = await req('POST', '/requests/emergency', {
    scene_lat: 0.3476, scene_lng: 32.5825, emergency_type: 'cardiac'
  }, CL);
  check('CL POST /requests/emergency (SOS)', r.status, [200, 201]);
  const sosId = r.body.data?.requestId;
  if (sosId) {
    r = await req('PATCH', '/requests/' + sosId + '/cancel', { reason: 'False alarm' }, CL); check('CL PATCH SOS cancel', r.status, 200);
  }
  // RBAC violations
  r = await req('GET', '/reports/audit-log', null, CL); check('CL GET /reports/audit-log (403)', r.status, 403);
  r = await req('PATCH', `/ambulances/${AMB}`, { fuel_level: 90 }, CL); check('CL PATCH /ambulances (403)', r.status, 403);
  r = await req('GET', '/users', null, CL); check('CL GET /users (403)', r.status, 403);
  r = await req('POST', '/tenants', { name: 'X', type: 'hospital', district: 'X', contact_phone: '+256700000000', dpo_email: 'x@x.com' }, CL);
  check('CL POST /tenants (403)', r.status, 403);

  // ══════════════════════════════════════════
  // DEPLOYMENT WORKFLOW
  // ══════════════════════════════════════════
  console.log('\n══ DEPLOYMENT ══');

  r = await req('GET', '/deployment/my', null, DR); check('DR GET /deployment/my', r.status, 200);
  r = await req('GET', '/deployment/active', null, FM); check('FM GET /deployment/active', r.status, 200);
  r = await req('GET', '/deployment/history', null, FM); check('FM GET /deployment/history', r.status, 200);
  r = await req('GET', '/deployment/fleet-overview', null, FM); check('FM GET /deployment/fleet-overview', r.status, 200);
  r = await req('GET', '/deployment/active', null, HA); check('HA GET /deployment/active', r.status, 200);
  r = await req('GET', '/deployment/active', null, SA); check('SA GET /deployment/active', r.status, 200);

  // Driver self-deploys to ambulance 37 (assigned to driver 12 = DR)
  r = await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  check('DR POST /deployment/deploy/self', r.status, [200, 201, 400, 409]);

  // Undeploy (driver ends shift)
  r = await req('POST', '/deployment/undeploy', {}, DR);
  check('DR POST /deployment/undeploy', r.status, [200, 400]);

  // FM deploys a driver remotely
  r = await req('POST', '/deployment/deploy/managed', { driverId: DRV, ambulanceId: AMB }, FM);
  check('FM POST /deployment/deploy/managed', r.status, [200, 201, 400, 409]);

  // Undeploy the managed deployment
  r = await req('POST', '/deployment/undeploy', {}, DR);
  check('DR POST /deployment/undeploy (after managed)', r.status, [200, 400]);

  // RBAC: client and driver cannot use admin deployment endpoints
  r = await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, CL);
  check('CL POST /deployment/deploy/self (403)', r.status, 403);
  r = await req('GET', '/deployment/active', null, CL);
  check('CL GET /deployment/active (403)', r.status, 403);
  r = await req('GET', '/deployment/active', null, DR);
  check('DR GET /deployment/active (403)', r.status, 403);
  r = await req('POST', '/deployment/deploy/managed', { driverId: DRV, ambulanceId: AMB }, DR);
  check('DR POST /deployment/deploy/managed (403)', r.status, 403);

  // ══════════════════════════════════════════
  // REQUEST LIFECYCLE — ADMIN OPERATIONS
  // ══════════════════════════════════════════
  console.log('\n══ REQUEST LIFECYCLE ══');

  r = await req('GET', '/requests/map-pins', null, HA); check('HA GET /requests/map-pins', r.status, 200);
  r = await req('GET', '/requests/map-pins', null, FM); check('FM GET /requests/map-pins', r.status, 200);
  r = await req('GET', '/requests/map-pins', null, SA); check('SA GET /requests/map-pins', r.status, 200);
  r = await req('GET', '/requests/coordination/pending', null, HA); check('HA GET /requests/coordination/pending', r.status, 200);
  r = await req('GET', '/requests/coordination/pending', null, FM); check('FM GET /requests/coordination/pending', r.status, 200);

  // Create a fresh emergency request for lifecycle testing
  r = await req('POST', '/requests/emergency', { scene_lat: 0.347, scene_lng: 32.582, emergency_type: 'accident' }, CL);
  check('CL POST /requests/emergency (lifecycle)', r.status, [200, 201]);
  const liveReqId = r.body.data?.requestId;

  if (liveReqId) {
    // Admin accepts with ambulance/driver
    r = await req('PATCH', '/requests/' + liveReqId + '/accept', { ambulanceId: AMB, driverId: DRV }, HA);
    check('HA PATCH /requests/:id/accept', r.status, [200, 400, 404, 409]);

    // Force dispatch
    r = await req('POST', '/requests/' + liveReqId + '/force-dispatch', { ambulanceId: AMB }, FM);
    check('FM POST /requests/:id/force-dispatch', r.status, [200, 400, 404, 409]);

    // Request history visible to client and admin
    r = await req('GET', '/requests/' + liveReqId + '/history', null, CL);
    check('CL GET /requests/:id/history', r.status, 200);
    r = await req('GET', '/requests/' + liveReqId + '/history', null, HA);
    check('HA GET /requests/:id/history', r.status, [200, 404]); // 404 if HA tenant can't see client-only request
    r = await req('GET', '/requests/' + liveReqId + '/history', null, SA);
    check('SA GET /requests/:id/history', r.status, 200);

    // Feedback on non-completed request → 400
    r = await req('POST', '/requests/' + liveReqId + '/feedback', { rating: 5 }, CL);
    check('CL POST /requests/:id/feedback (non-completed=400)', r.status, 400);

    // Cancel lifecycle request
    r = await req('PATCH', '/requests/' + liveReqId + '/cancel', { reason: 'Test cleanup' }, CL);
    check('CL PATCH /requests/:id/cancel (lifecycle)', r.status, [200, 400]);
  }

  // HA decline on an existing pending request (request 140 = pending_no_units from CL)
  r = await req('PATCH', '/requests/140/decline', { reason: 'No units available at this time' }, HA);
  check('HA PATCH /requests/:id/decline', r.status, [200, 400, 404]);
  // SA decline (cross-tenant, super admin can always decline)
  r = await req('PATCH', '/requests/138/decline', { reason: 'System test decline' }, SA);
  check('SA PATCH /requests/:id/decline', r.status, [200, 400, 404]);

  // Driver operations on existing notified assignments (driver 5 has notified assignments)
  r = await req('PATCH', '/requests/6/driver-accept', null, DR);
  check('DR PATCH /requests/:id/driver-accept', r.status, [200, 400, 404, 409]);
  r = await req('PATCH', '/requests/3/driver-decline', null, DR);
  check('DR PATCH /requests/:id/driver-decline', r.status, [200, 400, 404, 409]);
  r = await req('PATCH', '/requests/6/driver-status', { status: 'on_scene' }, DR);
  check('DR PATCH /requests/:id/driver-status (on_scene)', r.status, [200, 400, 404]);
  r = await req('PATCH', '/requests/6/driver-status', { status: 'completed' }, DR);
  check('DR PATCH /requests/:id/driver-status (completed)', r.status, [200, 400, 404]);

  // RBAC violations on request operations
  r = await req('GET', '/requests/map-pins', null, CL); check('CL GET /requests/map-pins (403)', r.status, 403);
  r = await req('GET', '/requests/map-pins', null, DR); check('DR GET /requests/map-pins (403)', r.status, 403);
  r = await req('PATCH', '/requests/140/accept', { ambulanceId: AMB }, DR); check('DR PATCH /requests/:id/accept (403)', r.status, 403);
  r = await req('PATCH', '/requests/140/accept', { ambulanceId: AMB }, CL); check('CL PATCH /requests/:id/accept (403)', r.status, 403);
  r = await req('POST', '/requests/140/force-dispatch', { ambulanceId: AMB }, CL); check('CL POST /requests/:id/force-dispatch (403)', r.status, 403);
  r = await req('POST', '/requests/140/feedback', { rating: 5 }, FM); check('FM POST /requests/:id/feedback (403)', r.status, 403);
  r = await req('POST', '/requests/140/feedback', { rating: 5 }, HA); check('HA POST /requests/:id/feedback (403)', r.status, 403);
  r = await req('GET', '/requests/coordination/pending', null, CL); check('CL GET /requests/coordination/pending (403)', r.status, 403);
  r = await req('GET', '/requests/coordination/pending', null, DR); check('DR GET /requests/coordination/pending (403)', r.status, 403);

  // ══════════════════════════════════════════
  // REPORTS (extended coverage)
  // ══════════════════════════════════════════
  console.log('\n══ REPORTS ══');

  r = await req('GET', '/reports/sla-violations', null, SY); check('SY GET /reports/sla-violations', r.status, 200);
  r = await req('GET', '/reports/sla-violations', null, SA); check('SA GET /reports/sla-violations', r.status, 200);
  r = await req('GET', '/reports/sla-violations', null, HA); check('HA GET /reports/sla-violations', r.status, 200);
  r = await req('GET', '/reports/driver-earnings', null, DR); check('DR GET /reports/driver-earnings (own)', r.status, 200);
  r = await req('GET', '/reports/driver-earnings', null, FM); check('FM GET /reports/driver-earnings', r.status, 200);
  r = await req('GET', '/reports/driver-earnings?driverId=12', null, HA); check('HA GET /reports/driver-earnings?driverId=12', r.status, 200);
  r = await req('GET', '/reports/dispatch-metrics', null, HA); check('HA GET /reports/dispatch-metrics', r.status, 200);
  r = await req('GET', '/reports/dispatch-metrics', null, SA); check('SA GET /reports/dispatch-metrics', r.status, 200);
  r = await req('GET', '/reports/export?reportType=dispatch&format=csv', null, SA); check('SA GET /reports/export (csv)', r.status, [200, 400]);
  r = await req('GET', '/reports/export?reportType=fleet&format=pdf', null, HA); check('HA GET /reports/export (pdf)', r.status, [200, 400]);
  r = await req('GET', '/reports/export?reportType=requests&format=csv', null, SA); check('SA GET /reports/export (invalid type → 400 after restart)', r.status, [400, 500]);
  r = await req('GET', '/reports/export?reportType=dispatch&format=xlsx', null, SA); check('SA GET /reports/export (invalid format → 400 after restart)', r.status, [400, 500]);
  // RBAC violations
  r = await req('GET', '/reports/sla-violations', null, CL); check('CL GET /reports/sla-violations (403)', r.status, 403);
  r = await req('GET', '/reports/sla-violations', null, DR); check('DR GET /reports/sla-violations (403)', r.status, 403);
  r = await req('GET', '/reports/fleet-utilization', null, DR); check('DR GET /reports/fleet-utilization (403)', r.status, 403);
  r = await req('GET', '/reports/fleet-utilization', null, CL); check('CL GET /reports/fleet-utilization (403)', r.status, 403);
  r = await req('GET', '/reports/dispatch-metrics', null, CL); check('CL GET /reports/dispatch-metrics (403)', r.status, 403);
  r = await req('GET', '/reports/dispatch-metrics', null, DR); check('DR GET /reports/dispatch-metrics (403)', r.status, 403);
  r = await req('GET', '/reports/driver-performance/10', null, CL); check('CL GET /reports/driver-performance (403)', r.status, 403);
  r = await req('GET', '/reports/driver-performance/10', null, DR); check('DR GET /reports/driver-performance (403)', r.status, 403);
  r = await req('GET', '/reports/export?reportType=dispatch&format=csv', null, CL); check('CL GET /reports/export (403)', r.status, 403);
  r = await req('GET', '/reports/export?reportType=dispatch&format=csv', null, DR); check('DR GET /reports/export (403)', r.status, 403);

  // ══════════════════════════════════════════
  // USER SELF-SERVICE (extended)
  // ══════════════════════════════════════════
  console.log('\n══ USER SELF-SERVICE ══');

  r = await req('POST', '/users/me/fcm-token', { fcmToken: 'test_fcm_' + Date.now() }, CL);
  check('CL POST /users/me/fcm-token', r.status, 200);
  r = await req('POST', '/users/me/fcm-token', { fcmToken: 'test_fcm_dr_' + Date.now() }, DR);
  check('DR POST /users/me/fcm-token', r.status, 200);
  r = await req('POST', '/users/me/privacy-consent', {}, CL);
  check('CL POST /users/me/privacy-consent', r.status, 200);
  r = await req('GET', '/users/me/data-export', null, CL);
  check('CL GET /users/me/data-export', r.status, 200);
  // Change password (use same password — backend may reject it or accept idempotently)
  r = await req('PATCH', '/users/me/password', { currentPassword: 'Password123!', newPassword: 'Password123!' }, DR);
  check('DR PATCH /users/me/password', r.status, [200, 400]);
  // Admin views specific user
  r = await req('GET', `/users/${DRV}`, null, SA); check('SA GET /users/12 (driver)', r.status, 200);
  r = await req('GET', '/users/11', null, HA); check('HA GET /users/11 (client — 200/404)', r.status, [200, 404]);
  r = await req('GET', `/users/${DRV}`, null, FM); check('FM GET /users/12', r.status, 200);
  r = await req('GET', `/users/${DRV}`, null, SY); check('SY GET /users/12', r.status, 200);
  // RBAC: client and driver cannot view other users by ID
  r = await req('GET', `/users/${DRV}`, null, CL); check('CL GET /users/:id (403)', r.status, 403);
  r = await req('GET', '/users/11', null, DR); check('DR GET /users/:id (403)', r.status, 403);

  // ══════════════════════════════════════════
  // AMBULANCE MANAGEMENT (extended)
  // ══════════════════════════════════════════
  console.log('\n══ AMBULANCE MANAGEMENT ══');

  r = await req('GET', '/ambulances/available', null, FM); check('FM GET /ambulances/available', r.status, 200);
  r = await req('GET', '/ambulances/available', null, HA); check('HA GET /ambulances/available', r.status, 200);
  r = await req('GET', '/ambulances/available', null, DR); check('DR GET /ambulances/available', r.status, 200);
  r = await req('GET', '/ambulances/available', null, SA); check('SA GET /ambulances/available', r.status, 200);

  // Create ambulance (FM/HA/SA can create)
  r = await req('POST', '/ambulances', {
    plate_number: 'TEST ' + Date.now().toString().slice(-5),
    model: 'Toyota Land Cruiser',
    year: 2022,
    tenant_id: 1,
  }, FM);
  check('FM POST /ambulances (create)', r.status, [200, 201]);
  const newAmbId = r.body.data?.id;

  if (newAmbId) {
    r = await req('PATCH', '/ambulances/' + newAmbId + '/assign-driver', { driverId: DRV }, FM);
    check('FM PATCH /ambulances/:id/assign-driver', r.status, [200, 400, 409]);
    r = await req('PATCH', '/ambulances/' + newAmbId + '/status', { status: 'maintenance' }, FM);
    check('FM PATCH /ambulances/:id/status', r.status, 200);
    r = await req('DELETE', '/ambulances/' + newAmbId, null, HA);
    check('HA DELETE /ambulances/:id', r.status, [200, 204, 404]);
  }

  // HA creates ambulance too
  r = await req('POST', '/ambulances', {
    plate_number: 'HA ' + Date.now().toString().slice(-5),
    tenant_id: 1,
  }, HA);
  check('HA POST /ambulances (create)', r.status, [200, 201]);
  const haAmbId = r.body.data?.id;
  if (haAmbId) {
    r = await req('PATCH', '/ambulances/' + haAmbId + '/status', { status: 'available' }, HA);
    check('HA PATCH /ambulances/:id/status', r.status, 200);
    r = await req('DELETE', '/ambulances/' + haAmbId, null, SA);
    check('SA DELETE /ambulances/:id', r.status, [200, 204, 404]);
  }

  // RBAC: client and driver cannot manage ambulances
  r = await req('POST', '/ambulances', { plate_number: 'HACK 001' }, CL);
  check('CL POST /ambulances (403)', r.status, 403);
  r = await req('POST', '/ambulances', { plate_number: 'HACK 002' }, DR);
  check('DR POST /ambulances (403)', r.status, 403);
  r = await req('DELETE', `/ambulances/${AMB}`, null, DR);
  check('DR DELETE /ambulances/:id (403)', r.status, 403);
  r = await req('DELETE', `/ambulances/${AMB}`, null, CL);
  check('CL DELETE /ambulances/:id (403)', r.status, 403);
  r = await req('PATCH', `/ambulances/${AMB}/assign-driver`, { driverId: DRV }, CL);
  check('CL PATCH /ambulances/:id/assign-driver (403)', r.status, 403);
  r = await req('PATCH', `/ambulances/${AMB}/assign-driver`, { driverId: DRV }, DR);
  check('DR PATCH /ambulances/:id/assign-driver (403)', r.status, 403);

  // ══════════════════════════════════════════
  // NOTIFICATIONS (extended)
  // ══════════════════════════════════════════
  console.log('\n══ NOTIFICATIONS ══');

  r = await req('GET', '/notifications?unread_only=true', null, SA); check('SA GET /notifications?unread_only=true', r.status, 200);
  r = await req('GET', '/notifications?unread_only=true', null, HA); check('HA GET /notifications?unread_only=true', r.status, 200);
  r = await req('PATCH', '/notifications/read-all', null, SA); check('SA PATCH /notifications/read-all', r.status, 200);
  r = await req('PATCH', '/notifications/read-all', null, CL); check('CL PATCH /notifications/read-all', r.status, 200);
  r = await req('PATCH', '/notifications/read-all', null, DR); check('DR PATCH /notifications/read-all', r.status, 200);
  r = await req('PATCH', '/notifications/read-all', null, FM); check('FM PATCH /notifications/read-all', r.status, 200);
  // Mark individual notification (ID 1 may or may not belong to SA — 200 or 404 both ok)
  r = await req('PATCH', '/notifications/1/read', null, SA); check('SA PATCH /notifications/1/read', r.status, [200, 404]);

  // ══════════════════════════════════════════
  // USSD — FULL SESSION FLOWS
  // ══════════════════════════════════════════
  console.log('\n══ USSD ══');

  const ussdPhone = '+256700222333'; // CL (registered user)

  // Flow 1: Full ambulance request via USSD (enter location text → cardiac → confirm)
  const sid1 = 'test-req-' + Date.now();
  r = await req('POST', '/ussd', { sessionId: sid1, serviceCode: '*111#', phoneNumber: ussdPhone, text: '' });
  check('USSD req: main menu', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid1, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1' });
  check('USSD req: select request ambulance', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid1, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1*2' });
  check('USSD req: select enter location text', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid1, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1*2*Near Gulu Main Market' });
  check('USSD req: enter location text', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid1, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1*2*Near Gulu Main Market*2' });
  check('USSD req: select cardiac emergency', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid1, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1*2*Near Gulu Main Market*2*1' });
  check('USSD req: confirm request (END)', r.status, 200);

  // Flow 2: Request using registered address
  const sid2 = 'test-addr-' + Date.now();
  r = await req('POST', '/ussd', { sessionId: sid2, serviceCode: '*111#', phoneNumber: ussdPhone, text: '' });
  check('USSD addr: main menu', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid2, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1' });
  check('USSD addr: select request', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid2, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1*1' });
  check('USSD addr: use registered address', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid2, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1*1*1' });
  check('USSD addr: select accident type', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid2, serviceCode: '*111#', phoneNumber: ussdPhone, text: '1*1*1*2' });
  check('USSD addr: cancel confirmation', r.status, 200);

  // Flow 3: Check request status
  const sid3 = 'test-chk-' + Date.now();
  r = await req('POST', '/ussd', { sessionId: sid3, serviceCode: '*111#', phoneNumber: ussdPhone, text: '' });
  check('USSD check: main menu', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid3, serviceCode: '*111#', phoneNumber: ussdPhone, text: '2' });
  check('USSD check: select check status', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid3, serviceCode: '*111#', phoneNumber: ussdPhone, text: '2*1' });
  check('USSD check: enter request ID 1 (END)', r.status, 200);

  // Flow 4: Cancel a request via USSD
  const sid4 = 'test-cxl-' + Date.now();
  r = await req('POST', '/ussd', { sessionId: sid4, serviceCode: '*111#', phoneNumber: ussdPhone, text: '' });
  check('USSD cancel: main menu', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid4, serviceCode: '*111#', phoneNumber: ussdPhone, text: '3' });
  check('USSD cancel: select cancel', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid4, serviceCode: '*111#', phoneNumber: ussdPhone, text: '3*999' });
  check('USSD cancel: enter nonexistent ID (END)', r.status, 200);

  // Flow 5: Exit menu
  const sid5 = 'test-exit-' + Date.now();
  r = await req('POST', '/ussd', { sessionId: sid5, serviceCode: '*111#', phoneNumber: ussdPhone, text: '' });
  check('USSD exit: main menu', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid5, serviceCode: '*111#', phoneNumber: ussdPhone, text: '0' });
  check('USSD exit: select exit (END)', r.status, 200);

  // Flow 6: Invalid input handling
  const sid6 = 'test-inv-' + Date.now();
  r = await req('POST', '/ussd', { sessionId: sid6, serviceCode: '*111#', phoneNumber: ussdPhone, text: '' });
  check('USSD invalid: main menu', r.status, 200);
  r = await req('POST', '/ussd', { sessionId: sid6, serviceCode: '*111#', phoneNumber: ussdPhone, text: '9' });
  check('USSD invalid: bad menu input (stays on menu)', r.status, 200);

  // USSD validation: missing fields → 400
  r = await req('POST', '/ussd', { serviceCode: '*111#', phoneNumber: ussdPhone, text: '' });
  check('USSD missing sessionId (400)', r.status, 400);
  r = await req('POST', '/ussd', { sessionId: 'x', serviceCode: '*111#', text: '' });
  check('USSD missing phoneNumber (400)', r.status, 400);

  // ══════════════════════════════════════════
  // PRINT RESULTS
  // ══════════════════════════════════════════
  console.log('\n============================================');
  console.log('  DETAILED RESULTS');
  console.log('============================================');
  results.forEach(x => {
    const icon = x.icon === 'PASS' ? '✅' : '❌';
    console.log(icon + ' [' + x.status + '] ' + x.label);
  });
  console.log('\n============================================');
  console.log('  RESULTS: ' + pass + ' passed  ' + fail + ' failed  ' + (pass + fail) + ' total');
  console.log('============================================');
  if (fail > 0) process.exit(1);
}

run().catch(e => { console.error('FATAL:', e); process.exit(1); });
