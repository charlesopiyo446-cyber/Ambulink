// Fires a real client emergency in the Gulu tenant so the web admin (+256771000001)
// gets the approval popup. Sets up a dispatch-eligible ambulance 22 first.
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
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).b.data?.accessToken;

(async () => {
  const DRIVER = await login('+256771000010'), FM = await login('+256771000003'), CLIENT = await login('+256771000020');
  console.log('logins:', { driver: !!DRIVER, fm: !!FM, client: !!CLIENT });

  // Clean slate so amb 22 is dispatch-eligible
  await db.query("UPDATE dispatch_assignments SET status='cancelled' WHERE status IN ('notified','accepted','en_route','on_scene','transporting','escalated')");
  await db.query("UPDATE dispatch_requests SET status='cancelled_admin' WHERE status IN ('pending','partially_accepted','in_progress','transporting','accepted','pending_no_units','pending_approval')");
  try { await cg.releaseAmbulanceLock(22); } catch (_) {}
  const inc = await req('GET', '/incidents?limit=100', null, FM);
  for (const i of (inc.b.data?.incidents || [])) { if (Number(i.ambulance_id) === 22 && ['high', 'critical'].includes(i.severity) && !['resolved', 'closed'].includes(i.resolution_status)) await req('PATCH', '/incidents/' + i.id + '/status', { resolution_status: 'resolved' }, FM); }
  await req('POST', '/deployment/deploy/self', { ambulanceId: 22 }, DRIVER);
  await req('PATCH', '/ambulances/22/status', { status: 'available' }, FM);
  await req('POST', '/location/update', { ambulanceId: 22, lat: 3.110, lng: 32.362, heading: 40, speed_kmh: 35, accuracy_m: 6, ts: Math.floor(Date.now() / 1000), driver_state: 'available' }, DRIVER);
  console.log('ambulance 22 deployed + available + GPS set');

  // Fire the emergency
  await req('POST', '/client/location', { lat: 3.1186, lng: 32.3692, accuracy_m: 10 }, CLIENT).catch(() => {});
  const em = await req('POST', '/requests/emergency', { scene_lat: 3.1186, scene_lng: 32.3692, scene_accuracy_m: 10, emergency_type: 'cardiac', ambulances_needed: 1, notes: 'WEB ADMIN POPUP TEST' }, CLIENT);
  console.log('emergency created:', em.s, 'requestId=', em.b.data?.requestId);
  console.log('\n>>> Look at your web admin screen NOW — the emergency approval popup should appear within a few seconds.');
  console.log('>>> requestId =', em.b.data?.requestId, '| You have ~60s to Approve before it auto-escalates.');
  process.exit(0);
})();
