/**
 * Regression — a `pending_no_units` emergency that RECOVERS (a unit becomes available
 * on retry) must be approvable. Bug (session 64): the retry created a pending_approval
 * assignment but left the request 'pending_no_units', so admin APPROVE 404'd and the
 * recovered emergency was silently unapprovable. Fix: offerCandidate resets the request
 * to 'pending' after creating the assignment.
 *   node _test_pending_no_units_recovery.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function req(m, p, b, t) {
  return new Promise((res) => { const d = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + p, method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } },
      x => { let s = ''; x.on('data', c => s += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(s) }); } catch { res({ s: x.statusCode, b: s }); } }); }); if (d) r.write(d); r.end(); });
}
const login = (ph, pw = 'Ambulink@123') => req('POST', '/auth/login', { phone: ph, password: pw }).then(r => r.b.data?.accessToken);
const reqStatus = async (id) => (await db.query('SELECT status FROM dispatch_requests WHERE id=?', [id]))[0]?.status;
const asgStatus = async (id) => (await db.query('SELECT status FROM dispatch_assignments WHERE request_id=? ORDER BY id DESC LIMIT 1', [id]))[0]?.status;

(async () => {
  console.log('=== Recovery: pending_no_units → unit appears → approvable ===\n');
  const CL = await login('+256701000901');
  const HA = await login('+256701000002');
  const DR = await login('+256701000006');
  ok('logins', !!CL && !!HA && !!DR); if (!CL || !HA || !DR) return done();

  // Clean slate with NO deployed units, amb1 incident-free.
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted','accepted','in_progress','transporting')");
  await db.query("UPDATE incident_reports SET resolution_status='resolved' WHERE ambulance_id=1 AND resolution_status NOT IN('resolved','closed')");
  const adm = await db.query("SELECT id FROM users WHERE tenant_id=1 AND role IN ('hospital_admin','hospital_sysadmin') AND is_active=1");
  for (const a of adm) await redis.client.del('ambulink:admin:busy:' + a.id);
  for (const p of ['ambulink:dispatch:amb:*', 'ambulink:live:amb:*']) { let c='0'; do { const [n,k]=await redis.client.scan(c,'MATCH',p,'COUNT',100); c=n; for (const x of k) await redis.client.del(x); } while (c!=='0'); }

  // 1) SOS with NO units → pending_no_units
  const em = await req('POST', '/requests/emergency', { scene_lat: 2.7762, scene_lng: 32.2912, emergency_type: 'cardiac' }, CL);
  const rid = em.b.data?.requestId; await sleep(2000);
  ok('no units available → request pending_no_units', (await reqStatus(rid)) === 'pending_no_units', 'req=' + await reqStatus(rid));

  // 2) a unit becomes available; the retry re-dispatches it
  await req('POST', '/deployment/deploy/managed', { driverId: 261, ambulanceId: 1 }, HA);
  const now = Math.floor(Date.now()/1000);
  await redis.client.hmset('ambulink:live:amb:1', { lat:'2.7760', lng:'32.2910', accuracy_m:'8', speed_kmh:'0', heading:'0', ts:String(now), status:'live', driver_state:'available' });
  await redis.client.expire('ambulink:live:amb:1', 400);
  await require('./src/services/dispatch/dispatchEngine').dispatch(rid); // simulates the retry worker
  await sleep(1500);

  ok('recovered → assignment pending_approval', (await asgStatus(rid)) === 'pending_approval', 'asg=' + await asgStatus(rid));
  ok('recovered → request restored to pending (THE FIX)', (await reqStatus(rid)) === 'pending', 'req=' + await reqStatus(rid));

  // 3) admin can now APPROVE (was 404 before the fix)
  const ap = await req('PATCH', `/requests/${rid}/accept`, {}, HA);
  ok('admin APPROVE succeeds (200, mode=approved)', ap.s === 200 && ap.b.data?.mode === 'approved', 'status ' + ap.s + ' ' + (ap.b?.error?.message || ''));

  // cleanup
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE id=?", [rid]).catch(() => {});
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'").catch(() => {});
  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed, ${fail} failed ===`); process.exit(fail ? 1 : 0); }
