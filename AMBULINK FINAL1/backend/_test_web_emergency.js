// Tests the EXACT data flow the web EmergencyAlertModal depends on:
//   1. admin + driver connect WebSocket (like the web does)
//   2. an emergency is fired
//   3. admin receives 'emergency_admin_alert' (with requestId) → modal opens
//      driver receives 'emergency_dispatch' (with requestId)  → modal opens
//   4. GET /requests/:id returns the fields the modal renders
//   5. live fleet position exists (the map marker)
//   6. admin Accept (PATCH /accept) succeeds
const WebSocket = require('ws');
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
const wsConnect = (token) => new Promise((resolve) => {
  const ws = new WebSocket('ws://localhost:3000/ws?token=' + token);
  const events = [];
  ws.on('message', (raw) => { try { events.push(JSON.parse(raw.toString())); } catch (_) {} });
  ws.on('open', () => resolve({ ws, events }));
  ws.on('error', () => resolve({ ws: null, events }));
});

(async () => {
  const results = [];
  const check = (name, cond) => { results.push(!!cond); console.log((cond ? 'PASS' : 'FAIL') + ': ' + name); };

  const ADMIN = await login('+256771000001'), DRIVER = await login('+256771000010'), FM = await login('+256771000003'), CLIENT = await login('+256771000020');
  check('logins (admin/driver/fm/client)', ADMIN && DRIVER && FM && CLIENT);

  // Ensure a clean, dispatch-eligible amb 22
  await db.query("UPDATE dispatch_assignments SET status='cancelled' WHERE status IN ('notified','accepted','en_route','on_scene','transporting','escalated')");
  await db.query("UPDATE dispatch_requests SET status='cancelled_admin' WHERE status IN ('pending','partially_accepted','in_progress','transporting','accepted','pending_no_units')");
  try { await cg.releaseAmbulanceLock(22); } catch (_) {}
  const inc = await req('GET', '/incidents?limit=100', null, FM);
  for (const i of (inc.b.data?.incidents || [])) { const sev = i.severity, rs = i.resolution_status; if (Number(i.ambulance_id) === 22 && ['high', 'critical'].includes(sev) && !['resolved', 'closed'].includes(rs)) await req('PATCH', '/incidents/' + i.id + '/status', { resolution_status: 'resolved' }, FM); }
  await req('POST', '/deployment/deploy/self', { ambulanceId: 22 }, DRIVER);
  await req('PATCH', '/ambulances/22/status', { status: 'available' }, FM);
  await req('POST', '/location/update', { ambulanceId: 22, lat: 3.110, lng: 32.362, heading: 40, speed_kmh: 35, accuracy_m: 6, ts: Math.floor(Date.now() / 1000), driver_state: 'available' }, DRIVER);

  const adminWs = await wsConnect(ADMIN), driverWs = await wsConnect(DRIVER);
  check('admin WS connected', adminWs.ws);
  check('driver WS connected', driverWs.ws);
  await new Promise(r => setTimeout(r, 500));

  await req('POST', '/client/location', { lat: 3.1186, lng: 32.3692, accuracy_m: 10 }, CLIENT).catch(() => {});
  const em = await req('POST', '/requests/emergency', { scene_lat: 3.1186, scene_lng: 32.3692, scene_accuracy_m: 10, emergency_type: 'cardiac', ambulances_needed: 1, notes: 'web modal test' }, CLIENT);
  const reqId = em.b.data?.requestId;
  check('emergency created (201)', em.s === 201 && reqId);

  await new Promise(r => setTimeout(r, 7000)); // let the dispatch + fan-out happen

  // Approval gate: the ADMIN is alerted on SOS (to APPROVE), but the DRIVER is NOT
  // alerted until the admin approves the release (checked after the accept below).
  const adminAlert = adminWs.events.find(e => e.type === 'emergency_admin_alert' && Number(e.data?.requestId) === Number(reqId));
  check('admin received emergency_admin_alert (requestId)', adminAlert);

  // What the modal fetches for its detail/map (raw API = snake_case; web converts to camel)
  const detail = await req('GET', '/requests/' + reqId, null, ADMIN);
  const r = detail.b.data;
  check('GET /requests/:id ok', detail.s === 200 && r);
  check('detail.emergency_type present', r && r.emergency_type);
  check('detail scene coords present', r && r.scene_lat != null && r.scene_lng != null);
  const asn = r?.assignments?.[0];
  check('detail assignment ambulance_id+plate', asn && asn.ambulance_id && asn.plate_number);

  const fleet = await req('GET', '/location/fleet', null, ADMIN);
  const liveUnit = (fleet.b.data || []).find(a => Number(a.ambulanceId ?? a.ambulance_id) === 22);
  check('live fleet position for map marker', liveUnit && liveUnit.lat != null);

  // Modal Accept button → admin accept (= APPROVE AMBULANCE RELEASE under the gate)
  const acc = await req('PATCH', '/requests/' + reqId + '/accept', {}, ADMIN);
  check('admin Accept (PATCH /accept) 200', acc.s === 200);

  // NOW the driver is released → must receive emergency_dispatch (gate Step 2).
  await new Promise(r => setTimeout(r, 2500));
  const driverAlert = driverWs.events.find(e => e.type === 'emergency_dispatch' && Number(e.data?.requestId) === Number(reqId));
  check('driver received emergency_dispatch AFTER approval (gate)', driverAlert);

  const passed = results.filter(Boolean).length;
  console.log('\n=== ' + passed + '/' + results.length + ' checks passed ===');
  adminWs.ws && adminWs.ws.close(); driverWs.ws && driverWs.ws.close();
  process.exit(passed === results.length ? 0 : 1);
})();
