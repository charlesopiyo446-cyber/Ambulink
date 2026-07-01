/**
 * Non-emergency (scheduled) booking workflow — full lifecycle + RBAC + no-auto-dispatch.
 *   node _test_non_emergency.js [port]
 * Contrast with emergency: NO nearest-search, NO 60s approval gate — a human (admin/
 * fleet/dispatcher) MANUALLY picks a roadworthy unit; an agreed amount may be captured.
 */
const http = require('http');
const db = require('./src/config/database');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
function req(m, p, b, t) {
  return new Promise((res) => { const d = b ? JSON.stringify(b) : null;
    const r = http.request({ hostname: 'localhost', port: PORT, path: '/api/v1' + p, method: m, headers: { 'Content-Type': 'application/json', ...(t ? { Authorization: 'Bearer ' + t } : {}) } },
      x => { let s = ''; x.on('data', c => s += c); x.on('end', () => { try { res({ s: x.statusCode, b: JSON.parse(s) }); } catch { res({ s: x.statusCode, b: s }); } }); }); if (d) r.write(d); r.end(); });
}
const login = (ph, pw = 'Ambulink@123') => req('POST', '/auth/login', { phone: ph, password: pw }).then(r => r.b.data?.accessToken);
const asg = async (rid) => (await db.query('SELECT ambulance_id,driver_id,status FROM dispatch_assignments WHERE request_id=? ORDER BY id DESC LIMIT 1', [rid]))[0];
const reqStatus = async (id) => (await db.query('SELECT status,request_type FROM dispatch_requests WHERE id=?', [id]))[0];

(async () => {
  console.log('=== Non-emergency booking workflow ===\n');
  const CL = await login('+256701000901');   // Gulu client
  const HA = await login('+256701000002');   // Gulu hospital admin
  const DR = await login('+256701000006');   // driver 261
  ok('logins (client/admin/driver)', !!CL && !!HA && !!DR); if (!CL || !HA || !DR) return done();

  // clean + deploy driver 261 -> amb1 (so the assigned unit has a driver to accept)
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  await db.query("UPDATE dispatch_requests SET status='cancelled' WHERE status IN ('pending','pending_no_units','partially_accepted','accepted','in_progress','transporting')");
  await db.query("UPDATE ambulances SET insurance_expiry='2027-12-31', maintenance_due_date='2027-12-31', status='available' WHERE id=1");
  await req('POST', '/deployment/deploy/managed', { driverId: 261, ambulanceId: 1 }, HA);

  // 1) Client creates a non-emergency booking
  const bk = await req('POST', '/requests/non-emergency', { destination_address: 'Lacor Hospital', notes: 'Scheduled dialysis transfer', ambulances_needed: 1 }, CL);
  const rid = bk.b.data?.requestId;
  ok('client creates non-emergency booking → 201', bk.s === 201, 'status ' + bk.s);
  const rs = await reqStatus(rid);
  ok('request_type = non_emergency, status = pending', rs?.request_type === 'non_emergency' && rs?.status === 'pending', `type=${rs?.request_type} status=${rs?.status}`);

  // 2) NOT auto-dispatched (no nearest-search) — no assignment should exist yet
  await sleep(1500);
  ok('NOT auto-dispatched (no assignment auto-created)', (await asg(rid)) == null, 'assignment=' + JSON.stringify(await asg(rid)));

  // 2b) Admin/fleet can DISCOVER the pending booking in their bookings list (so they can
  //     assign it). Regression guard for the listRequests INNER-JOIN bug that hid all
  //     unassigned bookings from the Scheduled-Bookings queue.
  const list = await req('GET', '/requests?request_type=non_emergency&status=pending&limit=50', null, HA);
  ok('admin DISCOVERS the pending booking in their list', (list.b.data?.requests || []).some(r => r.id === rid), 'ids=' + (list.b.data?.requests || []).map(r => r.id).join(','));

  // 3) RBAC: a CLIENT cannot assign a booking
  const cliAssign = await req('POST', `/requests/${rid}/assign-booking`, { ambulanceId: 1 }, CL);
  ok('client CANNOT assign-booking → 403', cliAssign.s === 403, 'status ' + cliAssign.s);

  // 4) Admin views assignable ambulances (manual pick)
  const av = await req('GET', `/requests/${rid}/assignable-ambulances`, null, HA);
  ok('admin sees assignable ambulances', av.s === 200 && (av.b.data?.ambulances || []).length > 0, 'count ' + (av.b.data?.ambulances || []).length);

  // 5) Admin manually ASSIGNS a unit (with an agreed amount)
  const as = await req('POST', `/requests/${rid}/assign-booking`, { ambulanceId: 1, agreedAmountUgx: 80000 }, HA);
  ok('admin assigns booking → 200', as.s === 200, as.b.data ? as.b.message : (as.b.error?.message || ('status ' + as.s)));
  await sleep(700);
  const a = await asg(rid);
  ok('assignment created → notified (NO approval gate)', a?.status === 'notified', 'amb' + a?.ambulance_id + ' status=' + a?.status);
  ok('assignment bound to the unit\'s driver (261)', a?.driver_id === 261, 'driver=' + a?.driver_id);

  // 6) Driver confirms + runs the trip
  const da = await req('PATCH', `/requests/${rid}/driver-accept`, {}, DR);
  ok('driver confirms → 200 accepted', da.s === 200 && da.b.data?.accepted, da.b.error?.message || '');
  for (const st of ['en_route', 'on_scene', 'on_board', 'completed']) { await req('PATCH', `/requests/${rid}/driver-status`, { status: st }, DR); await sleep(150); }
  ok('trip completes → request completed', (await reqStatus(rid))?.status === 'completed', 'status=' + (await reqStatus(rid))?.status);
  ok('ambulance auto-returned to available', (await db.query('SELECT status FROM ambulances WHERE id=1'))[0]?.status === 'available');

  // cleanup
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE status='active'");
  done();
})().catch(e => { console.error('FATAL', e); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed, ${fail} failed ===`); process.exit(fail ? 1 : 0); }
