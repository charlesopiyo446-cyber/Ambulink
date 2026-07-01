/**
 * Decline → INSTANT escalation, and "no reachable admin → skip to next-nearest".
 *   node _test_decline_escalate.js [port]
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
const asg = async (rid, ambId) => (await db.query('SELECT status FROM dispatch_assignments WHERE request_id=? AND ambulance_id=? ORDER BY id DESC LIMIT 1', [rid, ambId]))[0]?.status;
const seedGps = async (id, lat, lng) => { const now = Math.floor(Date.now()/1000); await redis.client.hmset('ambulink:live:amb:'+id, { lat:String(lat), lng:String(lng), accuracy_m:'8', speed_kmh:'0', heading:'0', ts:String(now), status:'live', driver_state:'available' }); await redis.client.expire('ambulink:live:amb:'+id, 400); };
const clean = async () => { await db.query("UPDATE deployments SET status='inactive',undeployed_at=NOW() WHERE status='active'"); await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted')"); for (const p of ['ambulink:dispatch:amb:*']) { let c='0'; do { const [n,k]=await redis.client.scan(c,'MATCH',p,'COUNT',100); c=n; for (const x of k) await redis.client.del(x); } while (c!=='0'); } };

(async () => {
  console.log('=== Decline → instant escalation + no-admin skip ===\n');
  const HA = await login('+256701000002');           // Gulu admin (id 257)
  const CL = await login('+256701000901');            // Gulu client
  ok('logins', !!HA && !!CL); if (!HA || !CL) return done();
  // make sure no Gulu admin is flagged Busy (so tenant has a reachable admin)
  const gAdmins = await db.query("SELECT id FROM users WHERE tenant_id=1 AND role IN ('hospital_admin','hospital_sysadmin') AND is_active=1");
  for (const a of gAdmins) await redis.client.del('ambulink:admin:busy:' + a.id);
  // resolve any open incident on amb1/amb2 so they're dispatchable
  await db.query("UPDATE incident_reports SET resolution_status='resolved' WHERE ambulance_id IN (1,2) AND resolution_status NOT IN('resolved','closed')");

  // ── Test 1: DECLINE → instant escalation to next-nearest ────────────────────
  await clean();
  // deploy amb1 (nearest) + amb2 (farther) — managed deploy via admin
  await req('POST', '/deployment/deploy/managed', { driverId: 261, ambulanceId: 1 }, HA);
  await req('POST', '/deployment/deploy/managed', { driverId: 276, ambulanceId: 2 }, HA);
  await seedGps(1, 2.7760, 32.2910);   // ~0 km from scene → nearest
  await seedGps(2, 2.7900, 32.3030);   // ~2 km → next nearest
  const em = await req('POST', '/requests/emergency', { scene_lat: 2.7762, scene_lng: 32.2912, emergency_type: 'cardiac' }, CL);
  const rid = em.b.data?.requestId; await sleep(2000);
  ok('SOS → amb1 (nearest) pending_approval', (await asg(rid, 1)) === 'pending_approval', 'amb1=' + await asg(rid, 1));

  const dec = await req('PATCH', `/requests/${rid}/decline`, { reason: 'cannot take' }, HA);
  ok('admin DECLINE returns 200 (works under gate now)', dec.s === 200, 'status ' + dec.s);
  await sleep(2500); // allow instant escalation to run
  ok('declined unit (amb1) → declined', (await asg(rid, 1)) === 'declined', 'amb1=' + await asg(rid, 1));
  ok('INSTANT escalated to next-nearest (amb2) → pending_approval', (await asg(rid, 2)) === 'pending_approval', 'amb2=' + await asg(rid, 2));
  const reqStatus = (await db.query('SELECT status FROM dispatch_requests WHERE id=?', [rid]))[0]?.status;
  ok('request still active (pending)', ['pending', 'partially_accepted'].includes(reqStatus), 'req=' + reqStatus);

  // ── Test 2: no reachable admin → unit skipped (not parked on pending_approval) ─
  await clean();
  await req('POST', '/deployment/deploy/managed', { driverId: 261, ambulanceId: 1 }, HA);
  await seedGps(1, 2.7760, 32.2910);
  // flag ALL Gulu admins Busy → tenant 1 has 0 reachable admins
  for (const a of gAdmins) await redis.client.set('ambulink:admin:busy:' + a.id, '1');
  const em2 = await req('POST', '/requests/emergency', { scene_lat: 2.7762, scene_lng: 32.2912, emergency_type: 'cardiac' }, CL);
  const rid2 = em2.b.data?.requestId; await sleep(2500);
  const a1 = await asg(rid2, 1);
  const r2 = (await db.query('SELECT status FROM dispatch_requests WHERE id=?', [rid2]))[0]?.status;
  ok('no reachable admin → nearest NOT parked on pending_approval', a1 !== 'pending_approval', 'amb1=' + a1 + ' req=' + r2);
  // clear Busy + re-dispatch → now it offers
  for (const a of gAdmins) await redis.client.del('ambulink:admin:busy:' + a.id);
  const de = require('./src/services/dispatch/dispatchEngine');
  await de.dispatch(rid2); await sleep(1500);
  ok('after admin reachable again → amb1 pending_approval', (await asg(rid2, 1)) === 'pending_approval', 'amb1=' + await asg(rid2, 1));

  // cleanup
  await clean();
  for (const a of gAdmins) await redis.client.del('ambulink:admin:busy:' + a.id);
  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed, ${fail} failed ===`); process.exit(fail ? 1 : 0); }
