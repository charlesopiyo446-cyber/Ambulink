/**
 * FLEET MAP visibility — a DEPLOYED (on-duty) ambulance must always appear in
 * /location/fleet so the web + mobile fleet maps plot it, even if its live GPS ping
 * lapsed past the freshness cap. An UNDEPLOYED unit with only an old position must NOT
 * be resurrected. Regression for "deployed & available but not on the map".
 *   node _test_fleet_deployed_visible.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const { FLEET_FALLBACK_MAX_AGE_S } = require('./src/config/constants');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };
function req(m, p, b, t) {
  return new Promise((res) => { const pd = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + p, method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } },
      x => { let d = ''; x.on('data', c => d += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(d) }); } catch { res({ s: x.statusCode, b: d }); } }); }); if (pd) r.write(pd); r.end(); });
}
const login = (phone, pw) => req('POST', '/auth/login', { phone, password: pw }).then(r => r.b.data?.accessToken);
const fleet = async (t) => (await req('GET', '/location/fleet', null, t)).b.data || [];
const AMB = 1, DRV_ID = 5;

(async () => {
  console.log('=== Fleet map: deployed units always visible ===\n');
  const HA = await login('+256771000001', 'Password123!');
  const DR = await login('+256771000010', 'Password123!');
  ok('logins', !!HA && !!DR); if (!HA || !DR) return done();

  // Clean amb1 state
  await req('POST', '/deployment/undeploy', {}, DR).catch(() => {});
  await redis.client.del('ambulink:live:amb:' + AMB).catch(() => {});

  // 1) Deploy + fresh GPS → appears LIVE (stale=false)
  await req('POST', '/deployment/deploy/self', { ambulanceId: AMB }, DR);
  await req('POST', '/location/update', { ambulanceId: AMB, lat: 2.7724, lng: 32.2881, accuracy_m: 8, speed_kmh: 10, heading: 90, ts: Math.floor(Date.now() / 1000) }, DR);
  await new Promise(r => setTimeout(r, 400));
  let f = await fleet(HA);
  let u = f.find(x => Number(x.ambulanceId) === AMB);
  ok('deployed + fresh GPS → on map, LIVE', !!u && u.stale === false, u && 'stale=' + u.stale);

  // 2) Deployed but live GPS lapsed + last position OLDER than the cap → still on map (stale)
  await redis.client.del('ambulink:live:amb:' + AMB);
  const old = Math.floor((Date.now() - (FLEET_FALLBACK_MAX_AGE_S + 3600) * 1000) / 1000); // 1h past the cap
  await db.query('UPDATE ambulances SET last_gps_at = FROM_UNIXTIME(?), last_lat=2.7724, last_lng=32.2881 WHERE id=?', [old, AMB]);
  f = await fleet(HA);
  u = f.find(x => Number(x.ambulanceId) === AMB);
  ok('deployed + STALE GPS (past cap) → STILL on map, flagged stale+deployed', !!u && u.stale === true && u.deployed === true, u ? `stale=${u.stale} deployed=${u.deployed}` : 'MISSING — regression!');

  // 3) NOT deployed + old position → must NOT be resurrected (no live GPS, past cap).
  //    NB: the API undeploy is intentionally blocked by the availability floor when this
  //    is the last unit ("last ambulance required by tenant policy") — which itself proves
  //    a deployed unit stays on the map. To isolate the getFleetLocations *display* branch
  //    for a genuinely non-deployed unit, end the deployment directly in the DB.
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE ambulance_id=? AND status='active'", [AMB]);
  await db.query("UPDATE ambulances SET current_driver_id=NULL, status='offline', last_gps_at=FROM_UNIXTIME(?) WHERE id=?", [old, AMB]);
  await redis.client.del('ambulink:live:amb:' + AMB);
  f = await fleet(HA);
  u = f.find(x => Number(x.ambulanceId) === AMB);
  ok('NOT deployed + old position → omitted (not resurrected)', !u, u ? 'still shown (stale=' + u.stale + ')' : 'omitted');

  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed, ${fail} failed ===`); process.exit(fail ? 1 : 0); }
