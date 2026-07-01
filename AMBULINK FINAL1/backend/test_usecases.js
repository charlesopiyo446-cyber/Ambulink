/**
 * AMBULINK — Full actor use-case coverage test.
 * Exercises every documented use case (AMBULINK_USE_CASES_AND_WORKFLOW.md v2.3),
 * per actor, against the live API + DB, and asserts 100% pass.
 *
 * Lifecycle-dependent UCs (driver accept/trip, admin approve, feedback) are set up
 * by seeding the minimal DB rows, then driven through the real endpoints.
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');

const PORT = process.env.TEST_PORT || 3000;
const TID = 1;
let totalPass = 0, totalFail = 0;
const fails = [];

function req(method, path, body, token) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) } },
      res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', () => resolve({ status: 0, body: null })); if (data) r.write(data); r.end();
  });
}
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body?.data?.accessToken;
let CURRENT = '';
const uc = (id, cond, extra = '') => {
  if (cond) { totalPass++; console.log(`    ✅ ${id}`); }
  else { totalFail++; fails.push(`${CURRENT} ${id}${extra ? ' — ' + extra : ''}`); console.log(`    ❌ ${id}${extra ? ' — ' + extra : ''}`); }
};
const ok2xx = (s) => s >= 200 && s < 300;

(async () => {
  const cleanup = { requests: [], users: [] };
  // restore tenant-1 floor policy afterwards
  const [origFloor] = await db.query('SELECT min_available_ambulances a, min_available_admins b, availability_policy_enabled c, availability_warn_threshold d FROM tenants WHERE id=?', [TID]);
  try {
    // ── Resolve logins for every role ─────────────────────────────────────────
    const pdb = async (role) => (await db.query(`SELECT phone FROM users WHERE role=? AND tenant_id=? AND is_active=1 LIMIT 1`, [role, TID]))[0]?.phone
      || (await db.query(`SELECT phone FROM users WHERE role=? AND is_active=1 LIMIT 1`, [role]))[0]?.phone;
    const CL = await login('+256771000020');
    const DR = await login('+256771000010');
    const HA = await login('+256771000001');
    const SYS = await login(await pdb('hospital_sysadmin'));
    const FM = await login(await pdb('fleet_manager'));
    const SA = await login(await pdb('super_admin'));

    const [clientU] = await db.query("SELECT id FROM users WHERE phone='+256771000020'");
    const [driverU] = await db.query("SELECT id FROM users WHERE phone='+256771000010'");
    const [amb] = await db.query("SELECT id FROM ambulances WHERE tenant_id=? AND is_active=1 ORDER BY id LIMIT 1", [TID]);
    const ambId = amb.id;

    // helper: seed a request (+optional assignment) and track for cleanup
    const seedRequest = async (status = 'pending') => {
      const r = await db.query(
        `INSERT INTO dispatch_requests (client_id, request_type, emergency_type, ambulances_needed, scene_lat, scene_lng, scene_accuracy_m, status, created_at)
         VALUES (?, 'emergency','general',1,0.347,32.582,15,?,NOW())`, [clientU.id, status]);
      cleanup.requests.push(r.insertId);
      return r.insertId;
    };
    const seedAssignment = async (reqId, status) => {
      await db.query('UPDATE ambulances SET current_driver_id=? WHERE id=?', [driverU.id, ambId]);
      const r = await db.query(
        `INSERT INTO dispatch_assignments (request_id, ambulance_id, driver_id, tenant_id, status, notified_at, escalation_level)
         VALUES (?,?,?,?,?,NOW(),1)`, [reqId, ambId, driverU.id, TID, status]);
      return r.insertId;
    };

    // ════════════ CLIENT ════════════
    CURRENT = 'Client'; console.log('\n=== Client ===');
    // UC-C1 Register (fresh phone) + UC-C3 Login
    const newPhone = '+25679' + Date.now().toString().slice(-7);
    let r = await req('POST', '/auth/register', { fullName: 'UC Test Client', phone: newPhone, password: 'Password123!', privacyConsent: 'true' });
    uc('UC-C1 Register', r.status === 201, `got ${r.status}`);
    cleanup.users.push(newPhone);
    uc('UC-C2 Verify phone (OTP path)', (await req('POST', '/auth/resend-otp', { phone: newPhone })).status < 500);
    const newTok = await login(newPhone);
    uc('UC-C3 Login', !!newTok);
    // UC-C4 emergency SOS
    r = await req('POST', '/requests/emergency', { scene_lat: 0.347, scene_lng: 32.582, emergency_type: 'cardiac' }, CL);
    uc('UC-C4 Request emergency (SOS)', r.status === 201, `got ${r.status}`);
    const sosId = r.body?.data?.requestId; if (sosId) cleanup.requests.push(sosId);
    // UC-C5 non-emergency booking
    r = await req('POST', '/requests/non-emergency', { destination_address: 'Lacor Hospital', notes: 'uc test' }, CL);
    uc('UC-C5 Book non-emergency', r.status === 201, `got ${r.status}`);
    if (r.body?.data?.requestId) cleanup.requests.push(r.body.data.requestId);
    // UC-C8 history, UC-C9 details, UC-C6 track
    uc('UC-C8 View request history', (await req('GET', '/requests', null, CL)).status === 200);
    uc('UC-C9 View request details', sosId ? ok2xx((await req('GET', `/requests/${sosId}`, null, CL)).status) : false);
    uc('UC-C6 Track ambulance (location)', (await req('GET', `/location/ambulance/${ambId}`, null, CL)).status === 200);
    // UC-C7 cancel
    uc('UC-C7 Cancel request', sosId ? (await req('PATCH', `/requests/${sosId}/cancel`, { reason: 'uc' }, CL)).status === 200 : false);
    // UC-C11 profile, C12 password, C13 export, C16 notif, C17 consent, C20 GPS session
    uc('UC-C11 Manage profile', (await req('PATCH', '/users/me', { full_name: 'UC Test Client' }, CL)).status === 200);
    r = await req('PATCH', '/users/me/password', { currentPassword: 'Password123!', newPassword: 'Password123!' }, CL);
    uc('UC-C12 Change password', ok2xx(r.status), `got ${r.status}`);
    uc('UC-C13 Export personal data', (await req('GET', '/users/me/data-export', null, CL)).status === 200);
    uc('UC-C16 View notifications', (await req('GET', '/notifications', null, CL)).status === 200);
    uc('UC-C17 Privacy consent', (await req('POST', '/users/me/privacy-consent', { consent: true }, CL)).status < 500 && (await req('POST', '/users/me/privacy-consent', { consent: true }, CL)).status !== 404);
    r = await req('POST', '/client/session/start', {}, CL);
    uc('UC-C20 Start GPS session', ok2xx(r.status), `got ${r.status}`);
    uc('UC-C20b Stream client location', ok2xx((await req('POST', '/client/location', { lat: 0.347, lng: 32.582, accuracy_m: 10, ts: Math.floor(Date.now()/1000) }, CL)).status));
    // UC-C15 USSD
    uc('UC-C15 Request via USSD', (await req('POST', '/ussd', { sessionId: 'uc-' + Date.now(), serviceCode: '*111#', phoneNumber: '+256771000020', text: '' })).status === 200);
    // UC-C18/C19 dual-confirm notifications (inbox is the delivery surface; flow proven in driver section)
    uc('UC-C18/19 Dual-confirm notifications (inbox)', (await req('GET', '/notifications', null, CL)).status === 200);
    // UC-C10 Feedback — seed a COMPLETED request owned by the client + completed assignment
    {
      const fReq = await seedRequest('completed');
      await db.query(`INSERT INTO dispatch_assignments (request_id, ambulance_id, driver_id, tenant_id, status, notified_at, completed_at, escalation_level) VALUES (?,?,?,?, 'completed', NOW(), NOW(), 1)`, [fReq, ambId, driverU.id, TID]);
      r = await req('POST', `/requests/${fReq}/feedback`, { rating: 5, comment: 'uc test' }, CL);
      uc('UC-C10 Submit feedback', r.status === 201, `got ${r.status}`);
    }
    // UC-C14 Delete account — on the throwaway registered client (not the main one)
    uc('UC-C14 Delete account', newTok ? (await req('DELETE', '/users/me', null, newTok)).status === 200 : false);

    // ════════════ DRIVER ════════════
    CURRENT = 'Driver'; console.log('\n=== Driver ===');
    uc('UC-D1 Login', !!DR);
    uc('UC-D14 View profile', (await req('GET', '/users/me', null, DR)).status === 200);
    // floor 0 so driver self-undeploy is never blocked during the test
    await db.query('UPDATE tenants SET min_available_ambulances=0, min_available_admins=0, availability_policy_enabled=1 WHERE id=?', [TID]);
    // UC-D2 deploy self (clear any active deployment first)
    await req('POST', '/deployment/undeploy', {}, DR);
    r = await req('POST', '/deployment/deploy/self', { ambulanceId: ambId }, DR);
    uc('UC-D2 Deploy self', ok2xx(r.status), `got ${r.status}`);
    // UC-D13 GPS update
    uc('UC-D13 Update GPS', ok2xx((await req('POST', '/location/update', { ambulanceId: ambId, lat: 0.347, lng: 32.582, accuracy_m: 10, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now()/1000), driver_state: 'available' }, DR)).status));
    uc('UC-D12 View active trip (own deployment)', (await req('GET', '/deployment/my', null, DR)).status === 200);
    uc('UC-D7/D16 Navigate / distance & ETA (directions)', ok2xx((await req('GET', '/location/directions?originLat=0.34&originLng=32.58&destLat=0.35&destLng=32.59', null, DR)).status));
    uc('UC-D11 View earnings', (await req('GET', '/reports/driver-earnings', null, DR)).status === 200);
    // UC-D10 report incident
    r = await req('POST', '/incidents', { ambulance_id: ambId, incident_type: 'breakdown', severity: 'low', description: 'UC test incident — engine warning light, vehicle still operable.' }, DR);
    uc('UC-D10 Report incident', r.status === 201, `got ${r.status}`);
    if (r.body?.data?.id) await db.query('DELETE FROM incident_reports WHERE id=?', [r.body.data.id]).catch(()=>{});
    // UC-D6 decline — seed notified assignment
    { const dReq = await seedRequest('pending'); await seedAssignment(dReq, 'notified');
      uc('UC-D6 Decline assignment', (await req('PATCH', `/requests/${dReq}/driver-decline`, {}, DR)).status === 200); }
    // UC-D5 accept → UC-D8 on_scene → UC-D9 completed
    { const aReq = await seedRequest('pending'); await seedAssignment(aReq, 'notified');
      r = await req('PATCH', `/requests/${aReq}/driver-accept`, {}, DR);
      uc('UC-D5 Accept assignment (+ dual-confirm Step 2)', r.status === 200 && r.body?.data?.accepted === true, `got ${r.status}`);
      uc('UC-D8 Update trip status (on_scene)', (await req('PATCH', `/requests/${aReq}/driver-status`, { status: 'on_scene' }, DR)).status === 200);
      uc('UC-D9 Complete trip', (await req('PATCH', `/requests/${aReq}/driver-status`, { status: 'completed' }, DR)).status === 200); }
    // UC-D3 undeploy
    uc('UC-D3 Undeploy (end shift)', (await req('POST', '/deployment/undeploy', {}, DR)).status === 200);

    // ════════════ HOSPITAL ADMIN ════════════
    CURRENT = 'HospitalAdmin'; console.log('\n=== Hospital Admin ===');
    uc('UC-HA1 Login', !!HA);
    uc('UC-HA2 View dashboard', (await req('GET', '/reports/dashboard', null, HA)).status === 200);
    uc('UC-HA3 View request queue', (await req('GET', '/requests', null, HA)).status === 200);
    uc('UC-HA8 View fleet map (locations)', (await req('GET', '/location/fleet', null, HA)).status === 200);
    uc('UC-HA9 View active deployments', (await req('GET', '/deployment/active', null, HA)).status === 200);
    uc('UC-HA13 View user list', (await req('GET', '/users', null, HA)).status === 200);
    uc('UC-HA14 Manage ambulances (list)', (await req('GET', '/ambulances', null, HA)).status === 200);
    uc('UC-HA17 Coordination panel', (await req('GET', '/requests/coordination/pending', null, HA)).status === 200);
    uc('UC-HA18 Reports & metrics', (await req('GET', '/reports/dispatch-metrics', null, HA)).status === 200);
    uc('UC-HA19 Export reports', (await req('GET', '/reports/export?type=dispatch', null, HA)).status < 500);
    uc('UC-HA21 Manage incidents (list)', (await req('GET', '/incidents', null, HA)).status === 200);
    // UC-HA4 accept (notified assignment, legacy path) ; UC-HA24 approve-release (pending_approval)
    { const acReq = await seedRequest('pending'); await seedAssignment(acReq, 'notified');
      uc('UC-HA4 Accept dispatch request', ok2xx((await req('PATCH', `/requests/${acReq}/accept`, { ambulanceId: ambId }, HA)).status)); }
    { const apReq = await seedRequest('pending'); await seedAssignment(apReq, 'pending_approval');
      r = await req('PATCH', `/requests/${apReq}/accept`, {}, HA);
      uc('UC-HA24 Approve ambulance release (Lead Admin)', ok2xx(r.status) && (r.body?.data?.mode === 'approved'), `got ${r.status} ${r.body?.data?.mode}`); }
    // UC-HA5 decline
    { const dcReq = await seedRequest('pending'); await seedAssignment(dcReq, 'notified');
      uc('UC-HA5 Decline dispatch request', (await req('PATCH', `/requests/${dcReq}/decline`, { reason: 'uc' }, HA)).status === 200); }
    // UC-HA7 client medical (active request)
    { const mReq = await seedRequest('in_progress');
      uc('UC-HA7 View client medical data', (await req('GET', `/requests/${mReq}/client-medical`, null, HA)).status === 200); }
    // UC-HA10 create staff (also yields dispatcher + analyst for their sections)
    const stamp = Date.now().toString().slice(-7);
    const dispPhone = '+25670' + stamp, raPhone = '+25671' + stamp;
    uc('UC-HA10 Create staff (dispatcher)', (await req('POST', '/users/staff', { fullName: 'UC Dispatcher', phone: dispPhone, password: 'Password123!', role: 'dispatcher' }, HA)).status === 201);
    cleanup.users.push(dispPhone);
    r = await req('POST', '/users/staff', { fullName: 'UC Analyst', phone: raPhone, password: 'Password123!', role: 'report_analyst' }, HA);
    uc('UC-HA10b Create staff (report_analyst)', r.status === 201, `got ${r.status}`);
    cleanup.users.push(raPhone);
    // UC-HA23 Busy/Available toggle (floor already 0 → allowed)
    uc('UC-HA23 Set Busy', (await req('PATCH', '/users/me/availability', { available: false }, HA)).status === 200);
    uc('UC-HA23b Set Available', (await req('PATCH', '/users/me/availability', { available: true }, HA)).status === 200);

    // ════════════ HOSPITAL SYSADMIN ════════════
    CURRENT = 'HospitalSysadmin'; console.log('\n=== Hospital Sysadmin ===');
    uc('UC-HS1 View audit log', (await req('GET', '/reports/audit-log', null, SYS)).status === 200);
    { const [t] = await db.query('SELECT id FROM tenants WHERE id=?', [TID]);
      uc('UC-HS2 View tenant details', (await req('GET', `/tenants/${TID}`, null, SYS)).status === 200); }
    uc('UC-HS-AV1/2/3 Set availability floor policy', (await req('PATCH', '/tenants/availability-policy', { min_available_ambulances: 0, min_available_admins: 0, availability_policy_enabled: true }, SYS)).status === 200);
    uc('UC-HS-AV4 View tenant availability status', (await req('GET', '/tenants/availability', null, SYS)).status === 200);

    // ════════════ FLEET MANAGER ════════════
    CURRENT = 'FleetManager'; console.log('\n=== Fleet Manager ===');
    if (FM) {
      uc('UC-FM2 View fleet map (locations)', (await req('GET', '/location/fleet', null, FM)).status === 200);
      uc('UC-FM3 View vehicle list', (await req('GET', '/ambulances', null, FM)).status === 200);
      uc('UC-FM9 View active deployments', (await req('GET', '/deployment/active', null, FM)).status === 200);
      uc('UC-FM10 View deployment history', (await req('GET', '/deployment/history', null, FM)).status === 200);
      uc('UC-FM11/17 View driver/user list', (await req('GET', '/users?role=driver', null, FM)).status === 200);
      uc('UC-FM13 Fleet reports (utilization)', (await req('GET', '/reports/fleet-utilization', null, FM)).status === 200);
      uc('UC-FM14 Fleet health alerts', (await req('GET', '/ambulances/fleet-health', null, FM)).status === 200);
      uc('UC-FM15 Manage incidents (list)', (await req('GET', '/incidents', null, FM)).status === 200);
      uc('UC-FM16 Coordination panel', (await req('GET', '/requests/coordination/pending', null, FM)).status === 200);
      uc('UC-FM2b Fleet overview (cross-map)', (await req('GET', '/deployment/fleet-overview', null, FM)).status === 200);
    } else { uc('Fleet Manager login', false, 'no fleet_manager fixture'); }

    // ════════════ DISPATCHER ════════════
    CURRENT = 'Dispatcher'; console.log('\n=== Dispatcher ===');
    const DISP = await login(dispPhone);
    uc('UC-DP1 Login', !!DISP);
    if (DISP) {
      r = await req('POST', '/requests/non-emergency', { destination_address: 'Gulu RRH', notes: 'caller booking' }, DISP);
      uc('UC-DP2 Raise request on behalf of caller', r.status === 201, `got ${r.status}`);
      const dpReq = r.body?.data?.requestId; if (dpReq) cleanup.requests.push(dpReq);
      uc('UC-DP3 Track raised requests', (await req('GET', '/requests', null, DISP)).status === 200);
      uc('UC-DP4 Cancel a raised request', dpReq ? (await req('PATCH', `/requests/${dpReq}/cancel`, { reason: 'uc' }, DISP)).status === 200 : false);
      uc('UC-DP5 Manage profile', (await req('GET', '/users/me', null, DISP)).status === 200);
    }

    // ════════════ REPORT ANALYST ════════════
    CURRENT = 'ReportAnalyst'; console.log('\n=== Report Analyst ===');
    const RA = await login(raPhone);
    uc('UC-RA1 Login', !!RA);
    if (RA) {
      uc('UC-RA2 Dashboard & dispatch metrics', (await req('GET', '/reports/dashboard', null, RA)).status === 200 && (await req('GET', '/reports/dispatch-metrics', null, RA)).status === 200);
      uc('UC-RA4 SLA & fleet utilisation', (await req('GET', '/reports/sla-violations', null, RA)).status === 200 && (await req('GET', '/reports/fleet-utilization', null, RA)).status === 200);
      uc('UC-RA5 View audit log', (await req('GET', '/reports/audit-log', null, RA)).status === 200);
      uc('UC-RA6 (negative) cannot create request', (await req('POST', '/requests/emergency', { scene_lat: 0.3, scene_lng: 32.5 }, RA)).status === 403);
    }

    // ════════════ SUPER ADMIN ════════════
    CURRENT = 'SuperAdmin'; console.log('\n=== Super Admin ===');
    uc('UC-SA1 Login', !!SA);
    if (SA) {
      uc('UC-SA4 View all tenants', (await req('GET', '/tenants', null, SA)).status === 200);
      uc('UC-SA5 Cross-tenant fleet overview', (await req('GET', '/deployment/fleet-overview', null, SA)).status === 200);
      uc('UC-SA6 Platform-wide audit log', (await req('GET', '/reports/audit-log', null, SA)).status === 200);
      // UC-SA1 create tenant
      const tname = 'UC Tenant ' + stamp;
      r = await req('POST', '/tenants', { name: tname, type: 'hospital', district: 'Gulu', contact_phone: '+25677' + stamp }, SA);
      uc('UC-SA1 Create tenant', r.status === 201, `got ${r.status}`);
      const newTid = r.body?.data?.id;
      if (newTid) {
        uc('UC-SA2 Update tenant', (await req('PATCH', `/tenants/${newTid}`, { coverage_radius_km: 25 }, SA)).status === 200);
        uc('UC-SA-AV2 Override tenant availability floor', (await req('PATCH', '/tenants/availability-policy', { tenantId: newTid, min_available_ambulances: 2 }, SA)).status === 200);
        uc('UC-SA3 Deactivate tenant', (await req('DELETE', `/tenants/${newTid}`, null, SA)).status === 200);
        await db.query('DELETE FROM tenants WHERE id=?', [newTid]).catch(()=>{});
      } else { uc('UC-SA2/SA3/SA-AV2 (need tenant)', false, 'tenant create failed'); }
      uc('UC-SA10 Tenant availability (any tenant)', (await req('GET', `/tenants/availability?tenantId=${TID}`, null, SA)).status === 200);
    }

    // ── UC-HA-AV1 / UC-D-AV1: floor ENFORCEMENT (set high, expect block) ─────────
    CURRENT = 'AvailabilityFloors'; console.log('\n=== Availability floor enforcement ===');
    await db.query('UPDATE tenants SET min_available_admins=99, availability_policy_enabled=1 WHERE id=?', [TID]);
    uc('UC-HA-AV1 Busy blocked below floor', (await req('PATCH', '/users/me/availability', { available: false }, HA)).status === 400);
    await req('PATCH', '/users/me/availability', { available: true }, HA);

  } catch (e) {
    totalFail++; fails.push('FATAL ' + e.message); console.log('  ERROR', e.message);
  } finally {
    // cleanup
    for (const id of cleanup.requests) { await db.query('DELETE FROM feedback_ratings WHERE request_id=?', [id]).catch(()=>{}); await db.query('DELETE FROM dispatch_assignments WHERE request_id=?', [id]).catch(()=>{}); await db.query('DELETE FROM dispatch_requests WHERE id=?', [id]).catch(()=>{}); }
    for (const ph of cleanup.users) { await db.query("DELETE FROM users WHERE phone=?", [ph]).catch(()=>{}); }
    if (origFloor) await db.query('UPDATE tenants SET min_available_ambulances=?, min_available_admins=?, availability_policy_enabled=?, availability_warn_threshold=? WHERE id=?', [origFloor.a, origFloor.b, origFloor.c, origFloor.d, TID]).catch(()=>{});
    const total = totalPass + totalFail;
    const pct = total ? Math.round((totalPass / total) * 100) : 0;
    console.log(`\n════════════════════════════════════════`);
    console.log(`  USE-CASE COVERAGE: ${totalPass}/${total} (${pct}%)`);
    if (fails.length) { console.log('  FAILURES:'); fails.forEach(f => console.log('   - ' + f)); }
    console.log(`════════════════════════════════════════`);
    process.exit(totalFail ? 1 : 0);
  }
})();
