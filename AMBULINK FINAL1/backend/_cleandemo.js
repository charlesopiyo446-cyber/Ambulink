// Atomic clean-demo: kill all stale requests (so their retry workers stop competing
// for the one ambulance), release the ambulance lock, refresh it, then fire ONE
// emergency — all before any background retry can re-lock the unit.
const http = require('http');
const db = require('./src/config/database');
const cg = require('./src/services/dispatch/collisionGuard');
function req(m, p, b, t) {
  return new Promise((res) => {
    const pd = b ? JSON.stringify(b) : null;
    const o = { hostname: 'localhost', port: 3000, path: '/api/v1' + p, method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } };
    const r = http.request(o, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); });
    if (pd) r.write(pd); r.end();
  });
}
const login = async p => (await req('POST', '/auth/login', { phone: p, password: 'Password123!' })).b.data?.accessToken;
const SCENE = { lat: 3.1186, lng: 32.3692 };
const AMB = 22;
(async () => {
  const DR = await login('+256771000010'), FM = await login('+256771000003'), CL = await login('+256771000020');
  // 1. Terminate every non-terminal request + its assignments so retry/escalation workers stop.
  await db.query("UPDATE dispatch_assignments SET status='cancelled' WHERE status IN ('notified','accepted','en_route','on_scene','transporting','escalated')");
  await db.query("UPDATE dispatch_requests SET status='cancelled_admin' WHERE status IN ('pending','partially_accepted','in_progress','transporting','accepted','pending_no_units')");
  // 2. Release the ambulance lock + free it.
  try { await cg.releaseAmbulanceLock(AMB); } catch (e) {}
  await db.query("UPDATE ambulances SET status='available' WHERE id=" + AMB);
  // 3. Resolve any open high incidents + ensure active deployment + fresh GPS.
  const inc = await req('GET', '/incidents?limit=100', null, FM);
  for (const i of (inc.b.data?.incidents || [])) { if (Number(i.ambulance_id) === AMB && ['high', 'critical'].includes(i.severity) && !['resolved', 'closed'].includes(i.resolution_status)) await req('PATCH', '/incidents/' + i.id + '/status', { resolution_status: 'resolved' }, FM); }
  await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  await req('PATCH', `/ambulances/${AMB}/status`, { status: 'available' }, FM);
  await req('POST', '/location/update', { ambulanceId: AMB, lat: 3.110, lng: 32.362, heading: 40, speed_kmh: 35, accuracy_m: 6, ts: Math.floor(Date.now() / 1000), driver_state: 'available' }, DR);
  const locked = await cg.isAmbulanceLocked(AMB).catch(() => '?');
  console.log('amb22 locked before fire:', locked);
  // 4. Fire immediately.
  await req('POST', '/client/location', { lat: SCENE.lat, lng: SCENE.lng, accuracy_m: 10 }, CL).catch(() => {});
  const em = await req('POST', '/requests/emergency', { scene_lat: SCENE.lat, scene_lng: SCENE.lng, scene_accuracy_m: 10, emergency_type: 'cardiac', ambulances_needed: 1, notes: 'CLEAN admin demo' }, CL);
  console.log('EMERGENCY:', em.s, JSON.stringify(em.b.data || em.b));
  process.exit(0);
})();
