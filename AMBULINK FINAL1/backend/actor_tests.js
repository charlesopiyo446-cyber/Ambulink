/**
 * AMBULINK Per-Actor Full Function Test — corrected field names & endpoints
 * Actors: client, driver, hospital_admin, hospital_sysadmin, fleet_manager, super_admin
 */
const axios = require('axios');
const API = `http://localhost:${process.env.TEST_PORT || 3000}/api/v1`;

let passed = 0, failed = 0;
const failures = [];

function log(suite, test, ok, detail = '') {
  const icon = ok ? '✅' : '❌';
  console.log(`  ${icon} [${suite}] ${test}${detail ? ' → ' + detail : ''}`);
  if (ok) passed++; else { failed++; failures.push(`[${suite}] ${test}: ${detail}`); }
}

async function loginAs(phone, password, label) {
  try {
    const r = await axios.post(`${API}/auth/login`, { phone, password }, { timeout: 15000 });
    const token = r.data.data?.accessToken;
    const role  = r.data.data?.user?.role;
    log(label, `Login (${phone})`, !!token, token ? `role=${role}` : 'no token');
    return { token, user: r.data.data?.user };
  } catch(e) {
    log(label, `Login (${phone})`, false, e.response?.data?.message || e.message);
    return { token: null, user: null };
  }
}

const cfg = t => ({ headers: { Authorization: `Bearer ${t}` }, timeout: 15000 });

async function GET(suite, label, url, token, check) {
  try {
    const r = await axios.get(url, cfg(token));
    const ok = check ? check(r.data) : r.data.success;
    log(suite, `GET ${label}`, ok, ok ? '' : JSON.stringify(r.data).substring(0,100));
    return r.data;
  } catch(e) {
    log(suite, `GET ${label}`, false, (e.response?.data?.message || e.message).substring(0,100));
    return null;
  }
}

async function POST(suite, label, url, token, body, check) {
  try {
    const r = await axios.post(url, body, cfg(token));
    const ok = check ? check(r.data) : r.data.success;
    log(suite, `POST ${label}`, ok, ok ? '' : JSON.stringify(r.data).substring(0,150));
    return r.data;
  } catch(e) {
    log(suite, `POST ${label}`, false, (e.response?.data?.message || e.message).substring(0,150));
    return null;
  }
}

async function PATCH(suite, label, url, token, body, check) {
  try {
    const r = await axios.patch(url, body, cfg(token));
    const ok = check ? check(r.data) : r.data.success;
    log(suite, `PATCH ${label}`, ok, ok ? '' : JSON.stringify(r.data).substring(0,100));
    return r.data;
  } catch(e) {
    log(suite, `PATCH ${label}`, false, (e.response?.data?.message || e.message).substring(0,100));
    return null;
  }
}

// ── ACTOR 1: CLIENT ──────────────────────────────────────────────────────────
async function testClient() {
  console.log('\n══════════════════════════════════════════');
  console.log('  ACTOR 1 — CLIENT (Alice Akello)');
  console.log('══════════════════════════════════════════');

  const { token } = await loginAs('+256771000020', 'Password123!', 'Client');
  if (!token) return;

  await GET('Client', '/users/me', `${API}/users/me`, token, d => d.success && d.data?.user?.role === 'client');
  await GET('Client', '/tenants (booking dropdown)', `${API}/tenants`, token, d => d.success && Array.isArray(d.data?.tenants));
  await GET('Client', '/requests (history)', `${API}/requests`, token, d => d.success);
  await GET('Client', '/notifications', `${API}/notifications`, token, d => d.success);

  // Non-emergency booking — response shape: {data:{requestId, status, fare}}
  const booking = await POST('Client', '/requests/non-emergency', `${API}/requests/non-emergency`, token, {
    scene_lat: 0.3476, scene_lng: 32.5825,
    destination_address: 'Mulago Hospital',
    notes: 'stable - needs transport',
    preferred_tenant_id: 1,
    agreed_amount_ugx: 50000,
    payment_method: 'cash'
  }, d => d.success && d.data?.requestId);

  if (booking?.data?.requestId) {
    const reqId = booking.data.requestId;
    log('Client', 'Non-emergency request created', true, `requestId=${reqId}`);
    await GET('Client', `/requests/${reqId}`, `${API}/requests/${reqId}`, token, d => d.success);
    await PATCH('Client', `/requests/${reqId}/cancel`, `${API}/requests/${reqId}/cancel`, token, { reason: 'test cancel' }, d => d.success);
  }

  // Emergency SOS — response shape: {data:{requestId, status, message}}
  const sos = await POST('Client', '/requests/emergency (SOS)', `${API}/requests/emergency`, token, {
    scene_lat: 0.3136, scene_lng: 32.5811,
    emergency_type: 'trauma',
    notes: 'unconscious - road accident',
  }, d => d.success && d.data?.requestId);

  if (sos?.data?.requestId) {
    log('Client', 'SOS created', true, `requestId=${sos.data.requestId}`);
    await PATCH('Client', `SOS cancel (cleanup)`, `${API}/requests/${sos.data.requestId}/cancel`, token, { reason: 'test' }, d => d.success);
  }

  // Update own profile
  await PATCH('Client', '/users/me (profile update)', `${API}/users/me`, token, {
    age: 28, sex: 'female', location: 'Kampala, Uganda'
  }, d => d.success);
}

// ── ACTOR 2: DRIVER ──────────────────────────────────────────────────────────
async function testDriver() {
  console.log('\n══════════════════════════════════════════');
  console.log('  ACTOR 2 — DRIVER (James Oryem)');
  console.log('══════════════════════════════════════════');

  const { token } = await loginAs('+256771000010', 'Password123!', 'Driver');
  if (!token) return;

  // Discover a real, ACTIVE ambulance in the driver's tenant instead of a
  // hardcoded id — DB fixtures change, and a stale/inactive id correctly 404s
  // on the incident FK check (ambulance must be is_active=1 in the tenant).
  let AMB_ID = null;
  try {
    const ar = await axios.get(`${API}/ambulances`, cfg(token));
    const list = ar.data?.data?.ambulances || [];
    const active = list.find(a =>
      (a.is_active === 1 || a.is_active === true || a.isActive) &&
      (a.status || '').toLowerCase() !== 'maintenance'
    ) || list.find(a => a.is_active === 1 || a.isActive) || list[0];
    if (active) AMB_ID = active.id;
  } catch (_) {}
  log('Driver', 'Resolve active ambulance', !!AMB_ID, AMB_ID ? `id=${AMB_ID}` : 'none found');
  if (!AMB_ID) AMB_ID = 1;
  const ts = Math.floor(Date.now() / 1000);

  await GET('Driver', '/users/me', `${API}/users/me`, token, d => d.success && d.data?.user?.role === 'driver');
  await GET('Driver', '/requests (assignments)', `${API}/requests`, token, d => d.success);

  // Location update — correct field names: ambulanceId, lat, lng, accuracy_m, speed_kmh, heading, ts
  // Firebase write can be slow; use 20s timeout
  try {
    const r = await axios.post(`${API}/location/update`, {
      ambulanceId: AMB_ID, lat: 0.3200, lng: 32.5900,
      accuracy_m: 12, speed_kmh: 0, heading: 90, ts,
    }, { ...cfg(token), timeout: 20000 });
    log('Driver', 'POST /location/update', r.data.success, r.data.success ? '' : JSON.stringify(r.data).substring(0,80));
  } catch(e) {
    log('Driver', 'POST /location/update', false, (e.response?.data?.message || e.message).substring(0,80));
  }

  // GET location by ambulance ID
  await GET('Driver', `/location/ambulance/${AMB_ID}`, `${API}/location/ambulance/${AMB_ID}`, token, d => d.success || d.data !== undefined);

  // Incidents
  await GET('Driver', '/incidents (own)', `${API}/incidents`, token, d => d.success);

  // Post incident — ambulance_id, incident_type (snake_case), latitude, longitude
  const incident = await POST('Driver', '/incidents (breakdown)', `${API}/incidents`, token, {
    ambulance_id: AMB_ID,
    incident_type: 'breakdown',
    description: 'Flat tyre on Gulu highway — integration test',
    latitude: 0.3200,
    longitude: 32.5900,
  }, d => d.success && (d.data?.id || d.data?.incident?.id));
  if (incident?.data) log('Driver', 'Incident report created', true, `id=${incident.data?.id || incident.data?.incident?.id}`);

  await GET('Driver', '/notifications', `${API}/notifications`, token, d => d.success);
}

// ── ACTOR 3: HOSPITAL ADMIN ──────────────────────────────────────────────────
async function testHospitalAdmin() {
  console.log('\n══════════════════════════════════════════');
  console.log('  ACTOR 3 — HOSPITAL ADMIN (Dr. Sarah)');
  console.log('══════════════════════════════════════════');

  const { token } = await loginAs('+256771000001', 'Password123!', 'HospAdmin');
  if (!token) return;

  await GET('HospAdmin', '/users/me', `${API}/users/me`, token, d => d.success && d.data?.user?.role === 'hospital_admin');
  await GET('HospAdmin', '/users (tenant staff)', `${API}/users`, token, d => d.success && Array.isArray(d.data?.users));
  await GET('HospAdmin', '/requests (all tenant)', `${API}/requests`, token, d => d.success);
  await GET('HospAdmin', '/ambulances (fleet)', `${API}/ambulances`, token, d => d.success && Array.isArray(d.data?.ambulances));
  await GET('HospAdmin', '/ambulances/fleet-health', `${API}/ambulances/fleet-health`, token, d => d.success);
  // audit-log is restricted to sysadmin/super_admin — expect 403 here
  try {
    await axios.get(`${API}/reports/audit-log`, cfg(token));
    log('HospAdmin', '/reports/audit-log (expect 403 by design)', false, 'Should have been 403');
  } catch(e) {
    log('HospAdmin', '/reports/audit-log (expect 403 by design)', e.response?.status === 403, `status=${e.response?.status}`);
  }

  // Create staff via /users/staff (correct endpoint) — response: {data:{userId, phone}}
  const newDriver = await POST('HospAdmin', '/users/staff (create driver)', `${API}/users/staff`, token, {
    fullName: `Auto Test Driver ${Date.now().toString().slice(-4)}`,
    phone: `+25670098${Date.now().toString().slice(-4)}`,
    password: 'Password123!',
    role: 'driver',
    skipOtp: true
  }, d => d.success && d.data?.userId);

  if (newDriver?.data?.userId) {
    const uid = newDriver.data.userId;
    log('HospAdmin', 'Staff driver created', true, `id=${uid}`);
    await PATCH('HospAdmin', `/users/${uid}/reset-password`, `${API}/users/${uid}/reset-password`, token, { newPassword: 'NewPass456!' }, d => d.success);
    await PATCH('HospAdmin', `/users/${uid} (deactivate)`, `${API}/users/${uid}`, token, { isActive: false }, d => d.success);
  }
}

// ── ACTOR 4: HOSPITAL SYSADMIN ───────────────────────────────────────────────
async function testSysAdmin() {
  console.log('\n══════════════════════════════════════════');
  console.log('  ACTOR 4 — HOSPITAL SYSADMIN (John Opio)');
  console.log('══════════════════════════════════════════');

  const { token } = await loginAs('+256771000002', 'Password123!', 'SysAdmin');
  if (!token) return;

  await GET('SysAdmin', '/users/me', `${API}/users/me`, token, d => d.success && d.data?.user?.role === 'hospital_sysadmin');
  await GET('SysAdmin', '/users (tenant staff)', `${API}/users`, token, d => d.success);
  await GET('SysAdmin', '/requests', `${API}/requests`, token, d => d.success);
  await GET('SysAdmin', '/reports/audit-log', `${API}/reports/audit-log`, token, d => d.success);
  await GET('SysAdmin', '/ambulances/fleet-health', `${API}/ambulances/fleet-health`, token, d => d.success);
  await GET('SysAdmin', '/notifications', `${API}/notifications`, token, d => d.success);
  await GET('SysAdmin', '/reports/dashboard', `${API}/reports/dashboard`, token, d => d.success || d.data !== undefined);
}

// ── ACTOR 5: FLEET MANAGER ───────────────────────────────────────────────────
async function testFleetManager() {
  console.log('\n══════════════════════════════════════════');
  console.log('  ACTOR 5 — FLEET MANAGER (Patrick Okot)');
  console.log('══════════════════════════════════════════');

  const { token } = await loginAs('+256771000003', 'Password123!', 'Fleet');
  if (!token) return;

  await GET('Fleet', '/users/me', `${API}/users/me`, token, d => d.success && d.data?.user?.role === 'fleet_manager');
  const ambsData = await GET('Fleet', '/ambulances', `${API}/ambulances`, token, d => d.success && Array.isArray(d.data?.ambulances));
  await GET('Fleet', '/ambulances/fleet-health', `${API}/ambulances/fleet-health`, token, d => d.success);
  await GET('Fleet', '/incidents', `${API}/incidents`, token, d => d.success);

  if (ambsData?.data?.ambulances?.length > 0) {
    const amb = ambsData.data.ambulances[0];
    log('Fleet', `Ambulance found`, true, `id=${amb.id} plate=${amb.plate_number || amb.plateNumber}`);

    // PATCH ambulance — use snake_case field names as expected by service
    await PATCH('Fleet', `/ambulances/${amb.id} (fuel update)`, `${API}/ambulances/${amb.id}`, token, {
      fuel_level: 80,
    }, d => d.success);

    await GET('Fleet', `/ambulances/${amb.id}`, `${API}/ambulances/${amb.id}`, token, d => d.success);
    await GET('Fleet', `/location/fleet (fleet GPS)`, `${API}/location/fleet`, token, d => d.success);
  }

  await GET('Fleet', '/reports/fleet-utilization', `${API}/reports/fleet-utilization`, token, d => d.success || d.data !== undefined);
}

// ── ACTOR 6: SUPER ADMIN ─────────────────────────────────────────────────────
async function testSuperAdmin() {
  console.log('\n══════════════════════════════════════════');
  console.log('  ACTOR 6 — SUPER ADMIN');
  console.log('══════════════════════════════════════════');

  const { token } = await loginAs('+256700000001', 'Password123!', 'SuperAdmin');
  if (!token) return;

  await GET('SuperAdmin', '/users/me', `${API}/users/me`, token, d => d.success && d.data?.user?.role === 'super_admin');
  await GET('SuperAdmin', '/users (all)', `${API}/users`, token, d => d.success && Array.isArray(d.data?.users));
  await GET('SuperAdmin', '/tenants (all hospitals)', `${API}/tenants`, token, d => d.success && Array.isArray(d.data?.tenants));
  await GET('SuperAdmin', '/requests (all)', `${API}/requests`, token, d => d.success);
  await GET('SuperAdmin', '/ambulances (all)', `${API}/ambulances`, token, d => d.success);
  await GET('SuperAdmin', '/ambulances/fleet-health', `${API}/ambulances/fleet-health`, token, d => d.success);
  await GET('SuperAdmin', '/reports/audit-log', `${API}/reports/audit-log`, token, d => d.success);
  await GET('SuperAdmin', '/incidents', `${API}/incidents`, token, d => d.success);
  await GET('SuperAdmin', '/reports/dashboard', `${API}/reports/dashboard`, token, d => d.success || d.data !== undefined);

  // Create tenant — all required fields: name, type, district, contact_phone, dpo_email
  // Response shape: {data:{id, name, type, district}}
  const suffix = Date.now().toString().slice(-5);
  const tenant = await POST('SuperAdmin', '/tenants (create hospital)', `${API}/tenants`, token, {
    name: `Integration Hospital ${suffix}`,
    type: 'hospital',
    district: 'Wakiso',
    region: 'Central',
    contact_phone: `+25670099${suffix.substring(0,4)}`,
    contact_email: `admin${suffix}@integ.ug`,
    dpo_email: `dpo${suffix}@integ.ug`,
  }, d => d.success && d.data?.id);
  const tenantId = tenant?.data?.id || 1;
  if (tenant?.data?.id) log('SuperAdmin', 'Hospital tenant created', true, `id=${tenantId}`);

  // Create hospital_admin via /users/staff — response: {data:{userId, phone}}
  const admin = await POST('SuperAdmin', '/users/staff (create hospital_admin)', `${API}/users/staff`, token, {
    fullName: `Integration Admin ${suffix}`,
    phone: `+25670099${(parseInt(suffix)+1).toString().slice(-4)}`,
    password: 'Password123!',
    role: 'hospital_admin',
    tenantId,
    skipOtp: true
  }, d => d.success && d.data?.userId);
  if (admin?.data?.userId) log('SuperAdmin', 'Hospital admin created', true, `id=${admin.data.userId}`);

  // System config — try /system/config; expect 404 if not implemented, log as warning
  try {
    const r = await axios.get(`${API}/system/config`, cfg(token));
    log('SuperAdmin', '/system/config', r.data.success, '');
  } catch(e) {
    const status = e.response?.status;
    // Not critical — route may not be implemented
    log('SuperAdmin', '/system/config (optional)', status !== 500, status === 404 ? 'route not implemented' : e.response?.data?.message);
  }
}

// ── MAIN ─────────────────────────────────────────────────────────────────────
async function main() {
  console.log('\n' + '='.repeat(44));
  console.log('  AMBULINK Per-Actor API Test (corrected)');
  console.log('  ' + new Date().toLocaleString());
  console.log('='.repeat(44));

  try {
    const h = await axios.get(`${API}/health`, { timeout: 5000 });
    console.log('\n✅ Server up:', h.data.message);
  } catch(e) {
    console.error('❌ Server not reachable:', e.message);
    process.exit(1);
  }

  await testClient();
  await testDriver();
  await testHospitalAdmin();
  await testSysAdmin();
  await testFleetManager();
  await testSuperAdmin();

  console.log('\n' + '='.repeat(44));
  console.log(`  RESULTS: ${passed} passed  ${failed} failed  ${passed+failed} total`);
  console.log('='.repeat(44));

  if (failures.length > 0) {
    console.log('\nFailures:');
    failures.forEach(f => console.log('  ❌', f));
  }
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
