/**
 * Prepare conditions for a LIVE mobile SOS that must dispatch to MBARARA (tenant 217)
 * so Robert Tumusiime's web admin gets the approval popup.
 *
 *  - Clean slate: undeploy ALL active deployments, cancel pending requests, clear locks
 *    => Mbarara becomes the ONLY dispatchable tenant, so dispatch routes there regardless
 *       of where the phone physically is (no distance cap in the engine).
 *  - Deploy one Mbarara unit and KEEP ITS GPS FRESH (re-ping every 30s) for ~30 min,
 *    because dispatch drops units whose GPS is older than 120s.
 *
 * Run in background; Ctrl-C / process exit stops the keep-alive.
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const PW = 'Ambulink@2026';
const TENANT = 217;
const UNIT = { lat: -0.6068, lng: 30.6485 };       // near Mbarara Regional Referral Hospital
const PING_EVERY_MS = 30000;
const RUN_FOR_MS = 30 * 60 * 1000;                 // keep ready for 30 minutes
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
function req(m, p, b, t) {
  return new Promise((res) => {
    const pd = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: 3000, path: '/api/v1' + p, method: m,
      headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}),
        ...(pd ? { 'Content-Length': Buffer.byteLength(pd) } : {}) } },
      x => { let d=''; x.on('data',c=>d+=c); x.on('end',()=>{ try{res({s:x.statusCode,b:JSON.parse(d)});}catch{res({s:x.statusCode,b:d});} }); });
    if (pd) r.write(pd); r.end();
  });
}
const login = (phone) => req('POST', '/auth/login', { phone, password: PW }).then(r => r.b.data?.accessToken);

(async () => {
  console.log('=== PREP: Mbarara (tenant 217) ready for a live mobile SOS ===');
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted')");
  let c='0'; do { const [n,k]=await redis.client.scan(c,'MATCH','ambulink:dispatch:amb:*','COUNT',100); c=n; for (const x of k) await redis.client.del(x); } while (c!=='0');

  const [amb] = await db.query('SELECT id, plate_number FROM ambulances WHERE tenant_id=? AND is_active=1 ORDER BY id LIMIT 1', [TENANT]);
  const DR = await login('+256770020011'); // Brian Mugisha (Mbarara driver)
  if (!DR || !amb) { console.log('SETUP FAILED', { DR: !!DR, amb: !!amb }); process.exit(1); }

  const dep = await req('POST', '/deployment/deploy/self', { ambulanceId: amb.id }, DR);
  console.log(`Deployed Mbarara unit ${amb.plate_number} (amb ${amb.id}): ${dep.s===200||dep.s===201?'OK':JSON.stringify(dep.b)}`);
  console.log('>>> Mbarara is now the ONLY dispatchable tenant. GPS keep-alive every 30s for 30 min.');
  console.log('>>> On MOBILE: log in as a CLIENT, allow GPS, tap Emergency SOS.');
  console.log('>>> Robert Tumusiime (web admin) will get the approval popup.\n');

  const started = Date.now();
  let n = 0;
  while (Date.now() - started < RUN_FOR_MS) {
    const r = await req('POST', '/location/update', { ambulanceId: amb.id, lat: UNIT.lat, lng: UNIT.lng, accuracy_m: 8, speed_kmh: 0, heading: 0, ts: Math.floor(Date.now()/1000) }, DR);
    n++;
    if (n % 4 === 1) console.log(`[${new Date().toLocaleTimeString()}] GPS ping #${n} -> ${r.s} (unit fresh & dispatchable)`);
    await sleep(PING_EVERY_MS);
  }
  console.log('Keep-alive window ended (30 min). Unit GPS will go stale in ~120s.');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
