/**
 * Fire the SAME client's SOS 4 times in a row and report what the server does
 * (dedup guard). Targets Mbarara (tenant 217) so there's a dispatchable unit.
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const PW = 'Ambulink@2026';
const TENANT = 217;
const SCENE = { lat: -0.6060, lng: 30.6490 };
const UNIT  = { lat: -0.6068, lng: 30.6485 };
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
  console.log('=== REPEAT SOS TEST — same client fires 4× ===\n');
  // clean slate + deploy a Mbarara unit so SOS reaches the approval gate
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted')");
  let c='0'; do { const [n,k]=await redis.client.scan(c,'MATCH','ambulink:dispatch:amb:*','COUNT',100); c=n; for (const x of k) await redis.client.del(x); } while (c!=='0');

  const [amb] = await db.query('SELECT id, plate_number FROM ambulances WHERE tenant_id=? AND is_active=1 ORDER BY id LIMIT 1', [TENANT]);
  const DR = await login('+256770020011');
  const CLIENT_PHONE = '+256770090002'; // Mary Akello
  const CL = await login(CLIENT_PHONE);
  const [clRow] = await db.query('SELECT id FROM users WHERE phone=?', [CLIENT_PHONE]);
  await req('POST','/deployment/deploy/self',{ambulanceId:amb.id},DR);
  await req('POST','/location/update',{ambulanceId:amb.id,lat:UNIT.lat,lng:UNIT.lng,accuracy_m:8,speed_kmh:0,heading:0,ts:Math.floor(Date.now()/1000)},DR);
  console.log(`Mbarara unit ${amb.plate_number} deployed. Client = Mary Akello (id ${clRow.id}).\n`);

  for (let i = 1; i <= 4; i++) {
    const em = await req('POST','/requests/emergency',{ scene_lat:SCENE.lat, scene_lng:SCENE.lng, scene_accuracy_m:10, emergency_type:'cardiac', notes:`repeat test #${i}` }, CL);
    console.log(`SOS #${i}: HTTP ${em.s} | requestId=${em.b.data?.requestId ?? em.b.data ?? '-'} | deduplicated=${em.b.data?.deduplicated ?? false} | msg="${em.b.message||''}"`);
    await sleep(1200);
  }

  // DB truth: how many OPEN emergency requests does this client now have?
  const open = await db.query(
    `SELECT id, status, created_at FROM dispatch_requests
      WHERE client_id=? AND request_type='emergency'
        AND status NOT IN ('completed','cancelled','cancelled_admin','failed')
      ORDER BY id DESC`, [clRow.id]);
  const assigns = await db.query(
    `SELECT a.id, a.request_id, a.status FROM dispatch_assignments a
      JOIN dispatch_requests r ON r.id=a.request_id
      WHERE r.client_id=? AND a.status NOT IN ('declined','failed','escalated','superseded','cancelled','completed')
      ORDER BY a.id DESC`, [clRow.id]);
  console.log(`\nDB STATE: ${open.length} OPEN emergency request(s) for this client ->`, open.map(o=>`#${o.id}(${o.status})`).join(', ')||'(none)');
  console.log(`           ${assigns.length} live assignment(s) ->`, assigns.map(a=>`asg${a.id}->req${a.request_id}(${a.status})`).join(', ')||'(none)');
  console.log(open.length<=1 ? '\n✓ DEDUP WORKS — repeated SOS did NOT create duplicate active emergencies.' : '\n✗ DUPLICATES CREATED.');
  setTimeout(()=>process.exit(0),400);
})().catch(e=>{console.error(e);process.exit(1);});
