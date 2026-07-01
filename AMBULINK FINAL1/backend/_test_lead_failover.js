/**
 * F5★ — Lead-Admin failover on disconnect (reconcilerWorker.sweepDisconnectedLeads).
 *
 * Once an emergency has a Lead Admin, every other admin is an Observer
 * (assertNotObserver). If the Lead's socket drops, those controls would freeze for
 * the whole tenant until the request terminates. This test drives a real emergency
 * to the approved (lead set) state over HTTP, then exercises the worker's failover
 * sweep directly — monkey-patching wsServer.isUserConnected to simulate who is online.
 *
 *   L-test-1  Lead online            → no failover, grace marker cleared.
 *   L-test-2  Lead offline (fresh)   → grace window opened, NO failover yet.
 *   L-test-3  Grace expired + another approving admin online → leadership promoted.
 *   L-test-4  Grace expired + nobody online → leadership cleared (lockout lifts).
 *
 * Run with the stack up (DB + Redis):  node _test_lead_failover.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const wsServer = require('./src/websocket/wsServer');

const PORT = parseInt(process.argv[2] || '3000', 10);
const LEAD_GONE_KEY = 'ambulink:lead_gone:';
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
const leadOf = async (reqId) => Number((await db.query('SELECT lead_admin_id FROM dispatch_requests WHERE id = ?', [reqId]))[0]?.lead_admin_id) || null;
const graceExists = async (reqId) => !!(await redis.client.get(`${LEAD_GONE_KEY}${reqId}`));
const lastFailover = async (reqId) => (await db.query(
  "SELECT metadata FROM audit_log WHERE action = 'LEAD_ADMIN_FAILOVER' AND entity_id = ? ORDER BY id DESC LIMIT 1", [reqId]))[0];

(async () => {
  console.log('=== F5: Lead-Admin failover on disconnect ===\n');
  const realIsConnected = wsServer.isUserConnected; // restore at the end
  const HA = await login('+256771000001');  // hospital_admin, user id 2
  const DR = await login('+256771000010');
  const CL = await login('+256771000020');
  ok('logins (HA/DR/CL)', !!HA && !!DR && !!CL);
  if (!HA || !DR || !CL) return done(realIsConnected);

  // ── Drive a real emergency to the "approved / lead set" state ────────────────
  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {});
  await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  await req('POST', '/location/update', { ambulanceId: AMB, lat: 0.347, lng: 32.582, accuracy_m: 12, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR);
  // A prior run may have left a stale dispatch lock on this ambulance — release it so
  // the fresh SOS can actually select the unit (otherwise dispatch finds no units).
  await redis.client.del(`ambulink:dispatch:amb:${AMB}`).catch(() => {});

  const sos = await req('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, emergency_type: 'cardiac' }, CL);
  const reqId = sos.body.data?.requestId;
  ok('emergency SOS created', !!reqId, 'status ' + sos.status);
  if (!reqId) return done(realIsConnected);

  // Dispatch is async (awaits Google Maps) — poll until the unit is pending_approval
  // rather than guessing a fixed delay.
  let asg;
  for (let i = 0; i < 20 && !(asg && asg.status === 'pending_approval'); i++) {
    await sleep(500);
    asg = (await db.query('SELECT status FROM dispatch_assignments WHERE request_id = ? ORDER BY id DESC LIMIT 1', [reqId]))[0];
  }
  ok('SOS produced a pending_approval unit', asg?.status === 'pending_approval', 'status=' + asg?.status);

  const approve = await req('PATCH', `/requests/${reqId}/accept`, {}, HA);
  ok('admin APPROVE release → lead set', approve.body?.data?.mode === 'approved', 'status ' + approve.status);
  const LEAD = await leadOf(reqId);                       // = HA's user id (2)
  ok('lead_admin_id is the approver', LEAD === 2, 'lead=' + LEAD);

  // The request's approved tenant + a SECOND approving admin (different tenant) so
  // there is a real promotion candidate for L-test-3.
  const reqTenant = Number((await db.query('SELECT tenant_id FROM request_tenant_approvals WHERE request_id = ? AND approved_by = ?', [reqId, LEAD]))[0]?.tenant_id);
  const otherTenant = (await db.query('SELECT id FROM tenants WHERE id <> ? ORDER BY id LIMIT 1', [reqTenant]))[0]?.id || null;
  const CANDIDATE = 3; // hospital_sysadmin (+256771000002), a valid admin user
  let candidateSeeded = false;
  if (otherTenant) {
    await db.query('INSERT IGNORE INTO request_tenant_approvals (request_id, tenant_id, approved_by) VALUES (?, ?, ?)', [reqId, otherTenant, CANDIDATE]);
    candidateSeeded = true;
  }

  // ── L-test-1: Lead online → no failover, grace cleared ───────────────────────
  const reconciler = require('./src/workers/reconcilerWorker');
  await redis.client.set(`${LEAD_GONE_KEY}${reqId}`, '1', 'EX', 600); // pretend a stale marker exists
  wsServer.isUserConnected = (id) => Number(id) === LEAD;              // only the lead is online
  await reconciler.sweepDisconnectedLeads();
  ok('lead online → leadership unchanged', (await leadOf(reqId)) === LEAD);
  ok('lead online → stale grace marker cleared', !(await graceExists(reqId)));

  // ── L-test-2: Lead offline (fresh) → grace opens, no failover yet ────────────
  wsServer.isUserConnected = () => false;                              // everyone offline
  await redis.client.del(`${LEAD_GONE_KEY}${reqId}`);
  await reconciler.sweepDisconnectedLeads();
  ok('lead offline (fresh) → no failover yet', (await leadOf(reqId)) === LEAD);
  ok('lead offline (fresh) → grace window opened', await graceExists(reqId));

  // ── L-test-3: grace expired + another admin online → promote ─────────────────
  if (candidateSeeded) {
    wsServer.isUserConnected = (id) => Number(id) === CANDIDATE;       // lead gone, candidate online
    await redis.client.set(`${LEAD_GONE_KEY}${reqId}`, String(Math.floor(Date.now() / 1000) - 60), 'EX', 600); // backdate past grace
    await reconciler.sweepDisconnectedLeads();
    await sleep(300); // audit log is fire-and-forget
    ok('grace expired + candidate online → leadership promoted', (await leadOf(reqId)) === CANDIDATE, 'lead=' + (await leadOf(reqId)));
    ok('promote → grace marker cleared', !(await graceExists(reqId)));
    const f3 = await lastFailover(reqId);
    const m3 = f3 && (typeof f3.metadata === 'string' ? JSON.parse(f3.metadata) : f3.metadata);
    ok('promote → audit LEAD_ADMIN_FAILOVER newLeadId', Number(m3?.newLeadId) === CANDIDATE, JSON.stringify(m3 || {}));
  } else {
    console.log('  SKIP  L-test-3 promote (no second tenant seeded)');
  }

  // ── L-test-4: grace expired + nobody online → clear leadership ───────────────
  await db.query('UPDATE dispatch_requests SET lead_admin_id = ? WHERE id = ?', [LEAD, reqId]); // reset lead to HA
  wsServer.isUserConnected = () => false;                              // nobody online
  await redis.client.set(`${LEAD_GONE_KEY}${reqId}`, String(Math.floor(Date.now() / 1000) - 60), 'EX', 600);
  await reconciler.sweepDisconnectedLeads();
  await sleep(300);
  ok('grace expired + nobody online → leadership CLEARED', (await leadOf(reqId)) === null, 'lead=' + (await leadOf(reqId)));
  const f4 = await lastFailover(reqId);
  const m4 = f4 && (typeof f4.metadata === 'string' ? JSON.parse(f4.metadata) : f4.metadata);
  ok('clear → audit newLeadId null', m4 && m4.newLeadId === null, JSON.stringify(m4 || {}));

  // ── cleanup ──────────────────────────────────────────────────────────────────
  await req('PATCH', `/requests/${reqId}/cancel`, { reason: 'test cleanup' }, CL).catch(() => {});
  await redis.client.del(`${LEAD_GONE_KEY}${reqId}`).catch(() => {});
  done(realIsConnected);
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done(restore) {
  if (restore) wsServer.isUserConnected = restore;
  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
