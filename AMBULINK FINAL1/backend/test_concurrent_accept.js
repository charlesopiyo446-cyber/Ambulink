/**
 * Concurrency regression test — driver-accept slot cap (double-dispatch guard).
 *
 * Reproduces the race where TWO drivers are simultaneously 'notified' for a
 * single-ambulance request and both tap Accept at the same instant. The fix
 * (request-row FOR UPDATE + needed-slot count gate in driverAccept) must ensure
 * exactly ONE driver wins (200) and the other is rejected (409 ALREADY_ACCEPTED),
 * with exactly one ambulance left en_route.
 *
 * Run: node test_concurrent_accept.js   (backend must be running on :3000)
 */
const http = require('http');
const db = require('./src/config/database');

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: 'localhost', port: 3000, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', reject);
    if (postData) r.write(postData);
    r.end();
  });
}
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body?.data?.accessToken;

let pass = 0, fail = 0;
const check = (label, cond) => { console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}`); cond ? pass++ : fail++; };

async function run() {
  console.log('=== Concurrent driver-accept slot-cap test ===\n');

  const t5 = await login('+256771000010'); // driver id 5
  const t6 = await login('+256771000011'); // driver id 6
  if (!t5 || !t6) { console.log('Could not log in both drivers (need +256771000010/11 @ Password123!)'); process.exit(1); }

  const AMB_A = 1, AMB_B = 2, DRV_A = 5, DRV_B = 6, CLIENT = 8, TENANT = 1;
  let reqId;

  try {
    // Seed a pending 1-ambulance request with TWO notified assignments (the race setup)
    const r = await db.query(
      `INSERT INTO dispatch_requests (client_id, request_type, status, scene_lat, scene_lng, ambulances_needed)
       VALUES (?, 'emergency', 'pending', 0.3476, 32.5825, 1)`, [CLIENT]
    );
    reqId = r.insertId;
    await db.query(
      `INSERT INTO dispatch_assignments (request_id, ambulance_id, driver_id, tenant_id, status, notified_at, escalation_level)
       VALUES (?, ?, ?, ?, 'notified', NOW(), 1), (?, ?, ?, ?, 'notified', NOW(), 1)`,
      [reqId, AMB_A, DRV_A, TENANT, reqId, AMB_B, DRV_B, TENANT]
    );

    // Fire both accepts at the same instant
    const [resA, resB] = await Promise.all([
      req('PATCH', `/requests/${reqId}/driver-accept`, {}, t5),
      req('PATCH', `/requests/${reqId}/driver-accept`, {}, t6),
    ]);

    const statuses = [resA.status, resB.status].sort((a, b) => a - b);
    console.log(`  driver A -> ${resA.status}, driver B -> ${resB.status}`);

    check('exactly one 200 and one 409 (no double-accept)', statuses[0] === 200 && statuses[1] === 409);

    const asg = await db.query(
      `SELECT status, COUNT(*) c FROM dispatch_assignments WHERE request_id = ? GROUP BY status`, [reqId]
    );
    const byStatus = Object.fromEntries(asg.map(a => [a.status, a.c]));
    check('exactly one assignment accepted', byStatus.accepted === 1);
    check('exactly one assignment superseded', byStatus.superseded === 1);

    const enroute = await db.query(
      `SELECT COUNT(*) c FROM ambulances WHERE id IN (?, ?) AND status = 'en_route'`, [AMB_A, AMB_B]
    );
    check('exactly one ambulance left en_route (not both)', enroute[0].c === 1);

    const [reqRow] = await db.query(`SELECT status FROM dispatch_requests WHERE id = ?`, [reqId]);
    check('request moved to in_progress', reqRow.status === 'in_progress');

  } finally {
    // Cleanup
    if (reqId) {
      await db.query(`DELETE FROM dispatch_assignments WHERE request_id = ?`, [reqId]).catch(() => {});
      await db.query(`DELETE FROM dispatch_requests WHERE id = ?`, [reqId]).catch(() => {});
    }
    await db.query(`UPDATE ambulances SET status = 'offline' WHERE id IN (1,2)`).catch(() => {});
  }

  console.log(`\n=== ${pass} passed  ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
run().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
