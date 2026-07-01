/**
 * F5 (completion half) — a COMPLETED emergency must leave no stale approval cache /
 * Lead Admin behind, exactly like a cancelled one. Drives a full emergency trip to
 * completion over HTTP, then asserts request_tenant_approvals is empty + lead_admin_id
 * is NULL for that request.
 *
 * Run with the stack up (DB + Redis) AND the new requestService code loaded:
 *   node _test_completion_cleanup.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');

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

(async () => {
  console.log('=== F5: completion clears approvals + Lead Admin ===\n');
  const HA = await login('+256771000001');
  const DR = await login('+256771000010');   // drives ambulance 1
  const DR2 = await login('+256771000011');   // drives ambulance 22
  const CL = await login('+256771000020');
  ok('logins (HA/DR/CL)', !!HA && !!DR && !!CL);
  if (!HA || !DR || !CL) return done();

  // Single deployed unit so the SOS always selects ambulance 1 / driver DR.
  if (DR2) await req('POST', '/deployment/undeploy', {}, DR2).catch(() => {});
  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {});
  await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  await req('POST', '/location/update', { ambulanceId: AMB, lat: 0.347, lng: 32.582, accuracy_m: 12, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR);
  await redis.client.del(`ambulink:dispatch:amb:${AMB}`).catch(() => {});

  const sos = await req('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, emergency_type: 'cardiac' }, CL);
  const reqId = sos.body.data?.requestId;
  ok('emergency SOS created', !!reqId, 'status ' + sos.status);
  if (!reqId) return done();

  let asg;
  for (let i = 0; i < 20 && !(asg && asg.status === 'pending_approval'); i++) {
    await sleep(500);
    asg = (await db.query('SELECT ambulance_id, status FROM dispatch_assignments WHERE request_id = ? ORDER BY id DESC LIMIT 1', [reqId]))[0];
  }
  ok('SOS produced a pending_approval unit (amb 1)', asg?.status === 'pending_approval' && Number(asg?.ambulance_id) === AMB, JSON.stringify(asg || {}));

  const approve = await req('PATCH', `/requests/${reqId}/accept`, {}, HA);
  ok('admin APPROVE release', approve.body?.data?.mode === 'approved', 'status ' + approve.status);
  const approvalsBefore = await db.query('SELECT COUNT(*) AS c FROM request_tenant_approvals WHERE request_id = ?', [reqId]);
  ok('approval row recorded (precondition)', Number(approvalsBefore[0]?.c) >= 1, 'count=' + approvalsBefore[0]?.c);

  // Driver confirms then drives the trip through to completion.
  const dAccept = await req('PATCH', `/requests/${reqId}/driver-accept`, {}, DR);
  ok('driver CONFIRM', dAccept.status === 200, 'status ' + dAccept.status);
  for (const s of ['en_route', 'on_scene', 'on_board', 'completed']) {
    const r = await req('PATCH', `/requests/${reqId}/driver-status`, { status: s }, DR);
    ok(`driver status → ${s}`, r.status === 200, 'status ' + r.status + ' ' + JSON.stringify(r.body?.error || ''));
    await sleep(200);
  }

  const reqRow = (await db.query('SELECT status, lead_admin_id FROM dispatch_requests WHERE id = ?', [reqId]))[0];
  ok('request marked completed', reqRow?.status === 'completed', 'status=' + reqRow?.status);

  const approvalsAfter = await db.query('SELECT COUNT(*) AS c FROM request_tenant_approvals WHERE request_id = ?', [reqId]);
  ok('completion CLEARED request_tenant_approvals', Number(approvalsAfter[0]?.c) === 0, 'count=' + approvalsAfter[0]?.c);
  ok('completion CLEARED lead_admin_id', reqRow?.lead_admin_id === null, 'lead=' + reqRow?.lead_admin_id);

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() {
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
