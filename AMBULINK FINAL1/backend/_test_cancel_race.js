/**
 * Cancel-vs-dispatch RACE regression.
 *
 * dispatch() runs fire-and-forget AFTER the SOS HTTP response and its candidate ranking
 * can take seconds (Google Maps). If a cancel lands in that window, the assignment the
 * background dispatch creates must NOT be left open on the now-cancelled request —
 * otherwise the ambulance is excluded from EVERY future dispatch/booking query (they all
 * skip units with an open assignment) and is silently removed from service forever.
 *
 * Verifies (over several iterations, cancelling immediately after SOS to hit the window):
 *   1. No open assignment is ever left on the cancelled request (no orphan).
 *   2. The ambulance is returned to 'available' (not stuck en_route/locked).
 *   3. The ambulance remains dispatchable — a fresh SOS after the race still gets a unit.
 *
 *   node _test_cancel_race.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function rq(m, p, b, t) {
  return new Promise((res) => {
    const pd = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + p, method: m,
      headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } },
      x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); });
    if (pd) r.write(pd); r.end();
  });
}
const login = (ph) => rq('POST', '/auth/login', { phone: ph, password: 'Password123!' }).then(r => r.b.data?.accessToken);
const AMB = 1;
const seedGps = (DR) => rq('POST', '/location/update', { ambulanceId: AMB, lat: 0.347, lng: 32.582, accuracy_m: 12, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR);
const openAssignments = (rid) => db.query(
  "SELECT id, status FROM dispatch_assignments WHERE request_id = ? AND status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting')", [rid]);
const ambStatus = async () => (await db.query('SELECT status FROM ambulances WHERE id = ?', [AMB]))[0]?.status;

(async () => {
  console.log('=== Cancel-vs-dispatch race regression ===\n');
  const HA = await login('+256771000001');
  const DR = await login('+256771000010');
  const CL = await login('+256771000020');
  ok('logins (HA/DR/CL)', !!HA && !!DR && !!CL);
  if (!HA || !DR || !CL) return done();

  const ITER = 5;
  let orphans = 0, stuck = 0;

  for (let i = 0; i < ITER; i++) {
    await rq('POST', '/deployment/undeploy', {}, DR).catch(() => {});
    await rq('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
    await seedGps(DR);

    // Fire SOS, then cancel as fast as possible to land inside the dispatch window.
    const r = await rq('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, emergency_type: 'cardiac' }, CL);
    const rid = r.b.data?.requestId;
    if (!rid) { ok(`iter ${i}: SOS created`, false, 'status ' + r.s); continue; }
    // tiny jitter so some iterations cancel pre-INSERT and some post-INSERT
    if (i % 2 === 0) await sleep(i * 60);
    await rq('PATCH', `/requests/${rid}/cancel`, { reason: 'race-test' }, HA);

    // Let any in-flight background dispatch finish, then check for an orphan.
    await sleep(2500);
    const open = await openAssignments(rid);
    if (open.length) { orphans++; console.log(`    iter ${i} rid=${rid} ORPHAN:`, JSON.stringify(open)); }
    const st = await ambStatus();
    if (st && !['available'].includes(st)) {
      // allow it only if a genuine open assignment elsewhere holds it (none here)
      stuck++; console.log(`    iter ${i} ambulance stuck status=${st}`);
    }
  }

  ok('no orphaned open assignment on any cancelled request', orphans === 0, `orphans=${orphans}/${ITER}`);
  ok('ambulance never left stuck non-available', stuck === 0, `stuck=${stuck}/${ITER}`);

  // Final proof the unit is still in service: a fresh SOS gets an assignment.
  await rq('POST', '/deployment/undeploy', {}, DR).catch(() => {});
  await rq('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  await seedGps(DR);
  const r2 = await rq('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, emergency_type: 'cardiac' }, CL);
  const rid2 = r2.b.data?.requestId;
  await sleep(2500);
  const got = rid2 ? await db.query('SELECT status FROM dispatch_assignments WHERE request_id = ? ORDER BY id DESC LIMIT 1', [rid2]) : [];
  ok('ambulance still dispatchable after the race (fresh SOS gets a unit)', got.length > 0, 'asg=' + (got[0]?.status || 'none'));
  // cleanup
  if (rid2) await rq('PATCH', `/requests/${rid2}/cancel`, { reason: 'cleanup' }, HA).catch(() => {});
  await rq('POST', '/deployment/undeploy', {}, DR).catch(() => {});

  done();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed, ${fail} failed ===`); process.exit(fail ? 1 : 0); }
