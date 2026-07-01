// Live driver GPS simulator for the admin demo: moves ambulance 22 from a start
// point toward the emergency scene near Gulu, posting every 3s for ~4 minutes, so
// the admin's tracking map (and fleet map) shows a real, moving ambulance.
const http = require('http');
function req(m, p, b, t) {
  return new Promise((res, rej) => {
    const pd = b ? JSON.stringify(b) : null;
    const o = { hostname: 'localhost', port: 3000, path: '/api/v1' + p, method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } };
    const r = http.request(o, x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); });
    r.on('error', rej); if (pd) r.write(pd); r.end();
  });
}
const login = async p => (await req('POST', '/auth/login', { phone: p, password: 'Password123!' })).b.data?.accessToken;

const SCENE = { lat: 3.1186, lng: 32.3692 };   // patient (near Gulu)
const START = { lat: 3.1095, lng: 32.3610 };   // ambulance starts ~1.3 km away
const STEPS = 80, INTERVAL = 3000, AMB = 22;

(async () => {
  const DR = await login('+256771000010'), FM = await login('+256771000003');
  // make sure amb22 is deployed, available, no open high incident
  const inc = await req('GET', '/incidents?limit=100', null, FM);
  for (const i of (inc.b.data?.incidents || [])) { if (Number(i.ambulance_id) === AMB && ['high', 'critical'].includes(i.severity) && !['resolved', 'closed'].includes(i.resolution_status)) await req('PATCH', `/incidents/${i.id}/status`, { resolution_status: 'resolved' }, FM); }
  await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  await req('PATCH', `/ambulances/${AMB}/status`, { status: 'available' }, FM);

  let i = 0;
  const tick = async () => {
    const f = Math.min(1, i / STEPS);
    const lat = START.lat + (SCENE.lat - START.lat) * f;
    const lng = START.lng + (SCENE.lng - START.lng) * f;
    // bearing toward scene (rough)
    const heading = (Math.atan2(SCENE.lng - lng, SCENE.lat - lat) * 180 / Math.PI + 360) % 360;
    await req('POST', '/location/update', { ambulanceId: AMB, lat, lng, heading, speed_kmh: f < 1 ? 35 : 0, accuracy_m: 6, ts: Math.floor(Date.now() / 1000), driver_state: 'available' }, DR).catch(() => {});
    if (i % 5 === 0) console.log(`tick ${i}: amb22 @ ${lat.toFixed(5)},${lng.toFixed(5)} (${(f*100)|0}% to scene)`);
    i++;
    if (i <= STEPS + 20) setTimeout(tick, INTERVAL);
    else { console.log('sim done'); process.exit(0); }
  };
  console.log('simulator running: amb22 moving toward', SCENE);
  tick();
})();
