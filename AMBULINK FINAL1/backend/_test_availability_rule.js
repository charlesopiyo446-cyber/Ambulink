/**
 * Ambulance availability rule:
 *   A deployed ambulance is selectable for emergencies UNLESS
 *     (a) it has an OPEN high/critical incident (until resolved OR redeployed), or
 *     (b) it is on an active trip — from driver "confirm going to scene" until "delivered"
 *         (completed) — after which it AUTOMATICALLY becomes selectable again.
 *   node _test_availability_rule.js [port]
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
const ambStatus = async (id) => (await db.query('SELECT status FROM ambulances WHERE id=?', [id]))[0]?.status;
const asgFor = async (rid, ambId) => (await db.query('SELECT status FROM dispatch_assignments WHERE request_id=? AND ambulance_id=? ORDER BY id DESC LIMIT 1', [rid, ambId]))[0]?.status;
const seedGps = async (id, lat, lng) => { const now = Math.floor(Date.now()/1000); await redis.client.hmset('ambulink:live:amb:'+id, { lat:String(lat), lng:String(lng), accuracy_m:'8', speed_kmh:'0', heading:'0', ts:String(now), status:'live', driver_state:'available' }); await redis.client.expire('ambulink:live:amb:'+id, 400); };
const clean = async () => { await db.query("UPDATE deployments SET status='inactive',undeployed_at=NOW() WHERE status='active'"); await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted','accepted','in_progress','transporting')"); let c='0'; do { const [n,k]=await redis.client.scan(c,'MATCH','ambulink:dispatch:amb:*','COUNT',100); c=n; for (const x of k) await redis.client.del(x); } while (c!=='0'); };
const deploy = (HA) => req('POST', '/deployment/deploy/managed', { driverId: 261, ambulanceId: 1 }, HA);
const AMB = 1;

(async () => {
  console.log('=== Ambulance availability rule (trip + incident) ===\n');
  const HA = await login('+256701000002'); const DR = await login('+256701000006'); const CL = await login('+256701000901');
  ok('logins', !!HA && !!DR && !!CL); if (!HA || !DR || !CL) return done();
  const gAdmins = await db.query("SELECT id FROM users WHERE tenant_id=1 AND role IN ('hospital_admin','hospital_sysadmin') AND is_active=1");
  for (const a of gAdmins) await redis.client.del('ambulink:admin:busy:' + a.id);
  await db.query("UPDATE incident_reports SET resolution_status='resolved' WHERE ambulance_id=1 AND resolution_status NOT IN('resolved','closed')");

  // ── PART A: trip lifecycle ──────────────────────────────────────────────────
  await clean(); await deploy(HA); await seedGps(AMB, 2.7760, 32.2910);
  let r1 = await req('POST', '/requests/emergency', { scene_lat: 2.7762, scene_lng: 32.2912, emergency_type: 'cardiac' }, CL);
  const rid1 = r1.b.data?.requestId; await sleep(1800);
  ok('A1 deployed+idle → SELECTABLE (SOS dispatched to it)', (await asgFor(rid1, AMB)) === 'pending_approval', 'amb1 asg=' + await asgFor(rid1, AMB));

  await req('PATCH', `/requests/${rid1}/accept`, {}, HA); await sleep(400);
  await req('PATCH', `/requests/${rid1}/driver-accept`, {}, DR); await sleep(600);
  ok('A2 driver CONFIRMED going to scene → ambulance status en_route', (await ambStatus(AMB)) === 'en_route', 'amb1 status=' + await ambStatus(AMB));

  await seedGps(AMB, 2.7760, 32.2910);
  let r2 = await req('POST', '/requests/emergency', { scene_lat: 2.7763, scene_lng: 32.2913, emergency_type: 'trauma' }, CL);
  const rid2 = r2.b.data?.requestId; await sleep(1800);
  const a2 = await asgFor(rid2, AMB); const req2 = (await db.query('SELECT status FROM dispatch_requests WHERE id=?', [rid2]))[0]?.status;
  ok('A3 on a trip → NOT selectable for a new emergency', a2 == null && req2 === 'pending_no_units', 'amb1 asg=' + a2 + ' req2=' + req2);
  await req('PATCH', `/requests/${rid2}/cancel`, { reason: 'test' }, CL).catch(() => {});

  // deliver: en_route → on_scene → on_board → completed
  for (const s of ['en_route', 'on_scene', 'on_board', 'completed']) { await req('PATCH', `/requests/${rid1}/driver-status`, { status: s }, DR); await sleep(200); }
  ok('A4 after "delivered" (completed) → ambulance status back to available', (await ambStatus(AMB)) === 'available', 'amb1 status=' + await ambStatus(AMB));

  await clean(); await deploy(HA); await seedGps(AMB, 2.7760, 32.2910);
  let r3 = await req('POST', '/requests/emergency', { scene_lat: 2.7762, scene_lng: 32.2912, emergency_type: 'cardiac' }, CL);
  const rid3 = r3.b.data?.requestId; await sleep(1800);
  ok('A5 delivered+idle again → SELECTABLE once more', (await asgFor(rid3, AMB)) === 'pending_approval', 'amb1 asg=' + await asgFor(rid3, AMB));
  await req('PATCH', `/requests/${rid3}/cancel`, { reason: 'test' }, CL).catch(() => {});

  // ── PART B: incident → unavailable; resolved/redeployed → available ─────────
  await clean(); await deploy(HA); await seedGps(AMB, 2.7760, 32.2910);
  await req('POST', '/incidents', { incident_type: 'breakdown', severity: 'critical', ambulance_id: AMB, description: 'Engine failure — vehicle is out of service and cannot drive' }, DR);
  let r4 = await req('POST', '/requests/emergency', { scene_lat: 2.7762, scene_lng: 32.2912, emergency_type: 'cardiac' }, CL);
  const rid4 = r4.b.data?.requestId; await sleep(1800);
  const a4 = await asgFor(rid4, AMB); const req4 = (await db.query('SELECT status FROM dispatch_requests WHERE id=?', [rid4]))[0]?.status;
  ok('B1 open critical incident → NOT selectable', a4 == null && req4 === 'pending_no_units', 'amb1 asg=' + a4 + ' req4=' + req4);
  await req('PATCH', `/requests/${rid4}/cancel`, { reason: 'test' }, CL).catch(() => {});

  // REDEPLOY (undeploy + deploy) — should auto-resolve the incident → selectable again
  const my = await req('GET', '/deployment/my', null, DR);
  const depId = my.b.data?.deployment?.id ?? my.b.data?.deploymentId;
  // force undeploy ignoring the floor (single-unit) by resolving via DB to avoid floor block
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE id=?", [depId]);
  await db.query("UPDATE ambulances SET status='offline', current_driver_id=NULL WHERE id=?", [AMB]);
  await redis.client.del('ambulink:deploy:driver:261').catch(() => {});
  await deploy(HA); // redeploy
  const openInc = (await db.query("SELECT COUNT(*) AS c FROM incident_reports WHERE ambulance_id=? AND severity IN ('high','critical') AND resolution_status NOT IN('resolved','closed')", [AMB]))[0]?.c;
  ok('B2 redeploy auto-resolved the open critical incident', Number(openInc) === 0, 'open critical incidents=' + openInc);
  await seedGps(AMB, 2.7760, 32.2910);
  let r5 = await req('POST', '/requests/emergency', { scene_lat: 2.7762, scene_lng: 32.2912, emergency_type: 'cardiac' }, CL);
  const rid5 = r5.b.data?.requestId; await sleep(1800);
  ok('B3 after REDEPLOY → SELECTABLE again (incident cleared)', (await asgFor(rid5, AMB)) === 'pending_approval', 'amb1 asg=' + await asgFor(rid5, AMB));

  await clean();
  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed, ${fail} failed ===`); process.exit(fail ? 1 : 0); }
