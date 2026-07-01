/**
 * Fire ONE emergency dispatched to MBARARA (tenant 217) and stop at the admin
 * approval gate, so the approval popup appears on the logged-in Mbarara admin's screen.
 *   node _trigger_mbarara_emergency.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const PORT = parseInt(process.argv[2] || '3000', 10);
const PW = 'Ambulink@2026';
const TENANT = 217;
// Mbarara Regional Referral Hospital ≈ -0.6075, 30.6480
const SCENE = { lat: -0.6060, lng: 30.6490 };
const UNIT  = { lat: -0.6068, lng: 30.6485 };
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function req(m, p, b, t) {
  return new Promise((res) => {
    const pd = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + p, method: m,
      headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}),
        ...(pd ? { 'Content-Length': Buffer.byteLength(pd) } : {}) } },
      x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); });
    if (pd) r.write(pd); r.end();
  });
}
const login = (phone) => req('POST', '/auth/login', { phone, password: PW }).then(r => r.b.data?.accessToken);

(async () => {
  console.log('=== TRIGGER emergency → MBARARA (tenant 217), stops at approval gate ===\n');

  // Clean slate so dispatch picks OUR Mbarara unit (only test data touched)
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted')");
  let c = '0'; do { const [n, k] = await redis.client.scan(c, 'MATCH', 'ambulink:dispatch:amb:*', 'COUNT', 100); c = n; for (const x of k) await redis.client.del(x); } while (c !== '0');

  const [amb] = await db.query('SELECT id, plate_number FROM ambulances WHERE tenant_id=? AND is_active=1 ORDER BY id LIMIT 1', [TENANT]);
  const DR = await login('+256770020011');  // Brian Mugisha (Mbarara driver)
  const CL = await login('+256770090002');  // Mary Akello (client)
  if (!DR || !CL || !amb) { console.log('SETUP FAILED', { DR: !!DR, CL: !!CL, amb: !!amb }); return done(); }

  const dep = await req('POST', '/deployment/deploy/self', { ambulanceId: amb.id }, DR);
  await req('POST', '/location/update', { ambulanceId: amb.id, lat: UNIT.lat, lng: UNIT.lng, accuracy_m: 8, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR);
  console.log(`driver deployed ${amb.plate_number} (amb ${amb.id}):`, dep.s === 200 || dep.s === 201 ? 'OK' : JSON.stringify(dep.b));

  await req('POST', '/client/location', { lat: SCENE.lat, lng: SCENE.lng, accuracy_m: 10 }, CL);

  const em = await req('POST', '/requests/emergency', { scene_lat: SCENE.lat, scene_lng: SCENE.lng, scene_accuracy_m: 10, emergency_type: 'cardiac', notes: 'TEST — chest pain (Mbarara admin screen test)' }, CL);
  const reqId = em.b.data?.requestId;
  console.log('emergency created:', em.s === 201 ? 'OK' : JSON.stringify(em.b), 'reqId=' + reqId);
  await sleep(2500);

  const [reqRow] = await db.query('SELECT status, preferred_tenant_id FROM dispatch_requests WHERE id=?', [reqId]);
  const [asg] = await db.query('SELECT id, ambulance_id, status FROM dispatch_assignments WHERE request_id=? ORDER BY id DESC LIMIT 1', [reqId]);
  console.log('request status :', reqRow?.status, '| tenant:', reqRow?.preferred_tenant_id);
  console.log('assignment     :', asg ? `${asg.status} (amb ${asg.ambulance_id}) — should be pending_approval` : 'NONE');

  const HA = await login('+256770020001'); // Robert Tumusiime (Mbarara admin)
  const q = await req('GET', '/requests/approvals/pending', null, HA);
  const item = (q.b.data?.approvals || []).find(a => Number(a.requestId) === Number(reqId));
  console.log('\nMBARARA admin approval queue entry:', item ? JSON.stringify({ plate: item.plateNumber, km: item.haversineDistKm, client: item.clientName }) : 'NOT FOUND');

  console.log('\n>>> The approval popup should now be on your Mbarara admin screen. reqId=' + reqId);
  console.log('>>> Approve within ~60s (auto-escalates after).');
  done();
})().catch(e => { console.error(e); done(); });

function done() { setTimeout(() => process.exit(0), 500); }
