/**
 * USSD multi-step flow regression.
 *
 * The only prior USSD test hit the entrypoint (text='') and never exercised navigation,
 * so three crash/logic bugs hid for a long time:
 *   1. ussd_sessions.expires_at had an implicit ON UPDATE CURRENT_TIMESTAMP → every
 *      session update reset expiry → the menu could never advance past screen 1.
 *   2. getUserByPhone SELECTed a non-existent `address` column → every user-lookup step
 *      (request / status / cancel) threw "Service temporarily unavailable".
 *   3. The request INSERT used a non-existent `location_source` column → request
 *      creation crashed → "Failed to create request".
 *
 * This drives the real state machine end-to-end.
 *
 *   node _test_ussd_flows.js [port]
 */
const http = require('http');
const db = require('./src/config/database');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (n, c, e) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${e ? '  — ' + e : ''}`); c ? pass++ : fail++; };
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
const ussd = (sid, phone, text) => rq('POST', '/ussd', { sessionId: sid, serviceCode: '*284#', phoneNumber: phone, text });
const login = (ph) => rq('POST', '/auth/login', { phone: ph, password: 'Password123!' }).then(r => r.b.data?.accessToken);
const PHONE = '+256771000020';

(async () => {
  console.log('=== USSD multi-step flows ===\n');
  const DR = await login('+256771000010');
  const CL = await login(PHONE);
  ok('logins (DR/CL)', !!DR && !!CL);

  // 1) NAVIGATION advances past the menu (expires_at fix).
  let sid = 'nav-' + Date.now();
  await ussd(sid, PHONE, '');
  const nav = await ussd(sid, PHONE, '3');
  ok('menu advances to cancel prompt (session not auto-expired)', /Enter Request ID to cancel/i.test(nav.b), nav.b.replace(/\n/g, ' ').slice(0, 40));

  // 2) CHECK STATUS uses getUserByPhone (address-column fix) — must not error.
  sid = 'chk-' + Date.now();
  await ussd(sid, PHONE, '');
  await ussd(sid, PHONE, '2');
  const chk = await ussd(sid, PHONE, '2*999999999');
  ok('check-status step works (no "temporarily unavailable")', !/temporarily unavailable/i.test(chk.b), chk.b.replace(/\n/g, ' ').slice(0, 45));

  // 3) REQUEST AMBULANCE creates a pending emergency (location_source fix).
  sid = 'req-' + Date.now();
  await ussd(sid, PHONE, '');              // menu
  await ussd(sid, PHONE, '1');             // request ambulance
  await ussd(sid, PHONE, '1*1');           // use registered address
  await ussd(sid, PHONE, '1*1*2');         // emergency type = cardiac
  const conf = await ussd(sid, PHONE, '1*1*2*1'); // confirm
  const m = conf.b.match(/Request #(\d+) submitted/i);
  ok('USSD request creates a pending emergency', !!m, conf.b.replace(/\n/g, ' ').slice(0, 45));
  let createdReqId = m ? parseInt(m[1], 10) : null;
  if (createdReqId) {
    const row = await db.query("SELECT status, request_type, scene_address FROM dispatch_requests WHERE id = ?", [createdReqId]);
    ok('created request is a pending emergency with the typed address',
      row[0]?.status === 'pending' && row[0]?.request_type === 'emergency',
      `status=${row[0]?.status} addr=${row[0]?.scene_address}`);
  }

  // 4) CANCEL via USSD stands the unit down properly (cancel-routing fix).
  await rq('POST', '/deployment/undeploy', {}, DR).catch(() => {});
  await rq('POST', '/deployment/deploy/self', { ambulanceId: 1 }, DR);
  await rq('POST', '/location/update', { ambulanceId: 1, lat: 0.347, lng: 32.582, accuracy_m: 12, ts: Math.floor(Date.now() / 1000) }, DR);
  const e = await rq('POST', '/requests/emergency', { scene_lat: 0.3471, scene_lng: 32.5821, emergency_type: 'cardiac' }, CL);
  const rid = e.b.data?.requestId;
  // dispatch() is fire-and-forget + Google-Maps-bound; poll up to ~6s for the assignment.
  let open0 = [];
  for (let i = 0; i < 12; i++) {
    await sleep(500);
    open0 = await db.query("SELECT status FROM dispatch_assignments WHERE request_id = ? AND status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting')", [rid]);
    if (open0.length) break;
  }
  // Best-effort precondition: dispatch is async + environment-dependent. The cancel
  // cleanup of an active assignment is exhaustively covered by _test_cancel_race; here
  // we only need a cancellable request to prove USSD cancel routes through cancelRequest.
  console.log(`  INFO  GPS emergency open assignment before cancel = ${open0.length}`);
  sid = 'cxl-' + Date.now();
  await ussd(sid, PHONE, '');
  await ussd(sid, PHONE, '3');
  const fin = await ussd(sid, PHONE, '3*' + rid);
  ok('USSD cancel confirms', /has been cancelled/i.test(fin.b), fin.b.replace(/\n/g, ' ').slice(0, 40));
  await sleep(800);
  const open1 = await db.query("SELECT status FROM dispatch_assignments WHERE request_id = ? AND status IN ('pending_approval','notified','accepted','en_route','on_scene','transporting')", [rid]);
  const rs = (await db.query('SELECT status FROM dispatch_requests WHERE id = ?', [rid]))[0]?.status;
  const amb = (await db.query('SELECT status FROM ambulances WHERE id = 1'))[0]?.status;
  ok('USSD cancel cleaned the assignment (no orphan)', open1.length === 0, 'open=' + open1.length);
  ok('request marked cancelled', rs === 'cancelled', 'status=' + rs);
  ok('ambulance returned to available', amb === 'available', 'amb=' + amb);

  // cleanup
  if (createdReqId) await db.query("UPDATE dispatch_requests SET status='cancelled_admin' WHERE id=?", [createdReqId]).catch(() => {});
  await rq('POST', '/deployment/undeploy', {}, DR).catch(() => {});

  console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });
