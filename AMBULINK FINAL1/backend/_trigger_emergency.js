/**
 * Fire ONE emergency in tenant 1 (e2e Gulu) and STOP at the admin approval gate,
 * so the approval popup appears on the logged-in admin's web screen.
 *   node _trigger_emergency.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const PORT = parseInt(process.argv[2] || '3000', 10);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

function req(m, p, b, t) {
  return new Promise((res) => {
    const pd = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + p, method: m,
      headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } },
      x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); });
    if (pd) r.write(pd); r.end();
  });
}
const login = (phone, pw = 'Password123!') => req('POST', '/auth/login', { phone, password: pw }).then(r => r.b.data?.accessToken);

(async () => {
  console.log('=== TRIGGER emergency (tenant 1) — stops at approval gate ===\n');

  // clean slate so dispatch picks our unit
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted')");
  let c = '0'; do { const [n, k] = await redis.client.scan(c, 'MATCH', 'ambulink:dispatch:amb:*', 'COUNT', 100); c = n; for (const x of k) await redis.client.del(x); } while (c !== '0');

  const DR = await login('+256771000010');   // driver → amb 1
  const CL = await login('+256771000020');   // client
  if (!DR || !CL) { console.log('LOGIN FAILED', { DR: !!DR, CL: !!CL }); return done(); }

  // Deploy driver + seed GPS near the scene so it's the nearest unit
  const dep = await req('POST', '/deployment/deploy/self', { ambulanceId: 1 }, DR);
  await req('POST', '/location/update', { ambulanceId: 1, lat: 0.3460, lng: 32.5810, accuracy_m: 8, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now() / 1000) }, DR);
  console.log('driver deployed amb 1:', dep.s === 200 || dep.s === 201 ? 'OK' : JSON.stringify(dep.b));

  // Client streams own location (so admin map has the client pin)
  await req('POST', '/client/location', { lat: 0.3471, lng: 32.5821, accuracy_m: 10 }, CL);

  // Fire the SOS
  const em = await req('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, scene_accuracy_m: 10, emergency_type: 'cardiac', notes: 'TEST — chest pain (web screen test)' }, CL);
  const reqId = em.b.data?.requestId;
  console.log('emergency created:', em.s === 201 ? 'OK' : JSON.stringify(em.b), 'reqId=' + reqId);
  await sleep(2500);

  const asg = (await db.query('SELECT id,ambulance_id,status FROM dispatch_assignments WHERE request_id=? ORDER BY id DESC LIMIT 1', [reqId]))[0];
  console.log('assignment status:', asg?.status, '(should be pending_approval)');

  const HA = await login('+256771000001');
  const q = await req('GET', '/requests/approvals/pending', null, HA);
  const item = (q.b.data?.approvals || []).find(a => Number(a.requestId) === Number(reqId));
  console.log('\nADMIN approval queue entry:', item ? JSON.stringify({ plate: item.plateNumber, km: item.haversineDistKm, client: item.clientName }) : 'NOT FOUND');

  console.log('\n>>> The approval popup should now be on the admin web screen.');
  console.log('>>> Approve within ~60s (auto-escalates after).  reqId=' + reqId);
  done();
})().catch(e => { console.error(e); done(); });

function done() { setTimeout(() => process.exit(0), 500); }
