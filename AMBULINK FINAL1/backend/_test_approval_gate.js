/**
 * Change Set A — Emergency approval gate (workflow (1)).
 * Requires EMERGENCY_APPROVAL_GATE=true (default). Verifies:
 *   A-test-1  SOS → assignment pending_approval; driver NOT notified until approval;
 *             admin APPROVE → driver released; driver confirm succeeds.
 *   A-test-2  First-wins: a second approval of the same (request,tenant) → 409.
 *   A-test-6  Observer lockout: a non-lead admin cannot decline → 403.
 */
const http = require('http');
const db = require('./src/config/database');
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
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body.data?.accessToken;
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const AMB = 1;
const seedGps = (DR) => req('POST', '/location/update', { ambulanceId: AMB, lat: 0.347, lng: 32.582, accuracy_m: 12, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR);
const assignStatus = async (reqId) => {
  const rows = await db.query('SELECT status, tenant_id FROM dispatch_assignments WHERE request_id = ? ORDER BY id DESC LIMIT 1', [reqId]);
  return rows[0] || {};
};

(async () => {
  console.log('=== Change Set A: emergency approval gate ===\n');
  const HA = await login('+256771000001');   // hospital_admin, tenant 1 (id 2)
  const SYS = await login('+256771000002');   // hospital_sysadmin, tenant 1 (id 3)
  const DR = await login('+256771000010');
  const CL = await login('+256771000020');
  ok('logins (HA/SYS/DR/CL)', !!HA && !!SYS && !!DR && !!CL);
  if (!HA || !SYS || !DR || !CL) return done();

  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {});
  await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  await seedGps(DR);

  // ── A-test-1: gate holds driver until approval ──────────────────────────────
  let r = await req('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, emergency_type: 'cardiac' }, CL);
  const reqId = r.body.data?.requestId;
  ok('SOS #1 created', !!reqId, 'status ' + r.status);
  await sleep(1500);

  const a1 = await assignStatus(reqId);
  ok('assignment is pending_approval (driver NOT yet notified)', a1.status === 'pending_approval', 'status=' + a1.status);

  const earlyDriver = await req('PATCH', `/requests/${reqId}/driver-accept`, {}, DR);
  ok('driver-accept BEFORE approval → 404', earlyDriver.status === 404, 'got ' + earlyDriver.status);

  const approve = await req('PATCH', `/requests/${reqId}/accept`, {}, HA);
  ok('admin APPROVE release → 200', approve.status === 200, 'got ' + approve.status + ' ' + JSON.stringify(approve.body?.error || ''));
  ok('approve returns mode=approved + isLead', approve.body?.data?.mode === 'approved' && approve.body?.data?.isLead === true, JSON.stringify(approve.body?.data || ''));

  const a1b = await assignStatus(reqId);
  ok('assignment promoted to notified after approval', a1b.status === 'notified', 'status=' + a1b.status);
  const leadRow = await db.query('SELECT lead_admin_id FROM dispatch_requests WHERE id = ?', [reqId]);
  ok('lead_admin_id set to approving admin (2)', Number(leadRow[0]?.lead_admin_id) === 2, 'lead=' + leadRow[0]?.lead_admin_id);

  // ── A-test-6: observer lockout (sysadmin is not the lead) ────────────────────
  const obsDecline = await req('PATCH', `/requests/${reqId}/decline`, { reason: 'observer attempt' }, SYS);
  ok('non-lead admin decline → 403 (observer lockout)', obsDecline.status === 403, 'got ' + obsDecline.status);

  // Driver now confirms — succeeds because the unit was released.
  const drvAccept = await req('PATCH', `/requests/${reqId}/driver-accept`, {}, DR);
  ok('driver CONFIRM after approval → 200', drvAccept.status === 200, 'got ' + drvAccept.status);

  await req('PATCH', `/requests/${reqId}/cancel`, { reason: 'test cleanup' }, HA).catch(() => {});
  await sleep(500);

  // ── A-test-2: first-wins (second approval of same request,tenant → 409) ──────
  await seedGps(DR);
  r = await req('POST', '/requests/emergency', { scene_lat: 0.3472, scene_lng: 32.5822, emergency_type: 'trauma' }, CL);
  const reqId2 = r.body.data?.requestId;
  ok('SOS #2 created', !!reqId2, 'status ' + r.status);
  await sleep(1500);
  const a2 = await assignStatus(reqId2);
  ok('SOS #2 assignment pending_approval', a2.status === 'pending_approval', 'status=' + a2.status);

  // Simulate another admin (id 3) having approved this tenant first.
  await db.query('INSERT IGNORE INTO request_tenant_approvals (request_id, tenant_id, approved_by) VALUES (?, ?, ?)', [reqId2, a2.tenant_id || 1, 3]);
  const second = await req('PATCH', `/requests/${reqId2}/accept`, {}, HA);
  ok('second approval → 409 ALREADY_APPROVED', second.status === 409 && (second.body?.error?.code === 'ALREADY_APPROVED'),
    'got ' + second.status + ' code=' + second.body?.error?.code);

  await req('PATCH', `/requests/${reqId2}/cancel`, { reason: 'test cleanup' }, HA).catch(() => {});
  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {});

  done();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed  ${fail} failed ===`); process.exit(fail ? 1 : 0); }
