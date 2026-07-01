/**
 * Verification for the Revised-Workflow emergency fixes:
 *   FIX 1 (§2.6) — escalation attempt cap raised to spec default 8.
 *   FIX 2 (§F2)  — a client cannot cancel once the patient is on board
 *                  (request status 'transporting'); admin/staff still can.
 *
 * Runs against the live MySQL + Redis using the app's own modules.
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const db = require('./src/config/database');
const constants = require('./src/config/constants');
const requestService = require('./src/services/request/requestService');
const fs = require('fs');

let pass = 0, fail = 0;
const ok = (name, cond, extra = '') => {
  if (cond) { pass++; console.log(`  PASS  ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.log(`  FAIL  ${name}${extra ? ' — ' + extra : ''}`); }
};

const insertRequest = async (clientId, status) => {
  const r = await db.query(
    `INSERT INTO dispatch_requests
       (client_id, request_type, emergency_type, ambulances_needed,
        scene_lat, scene_lng, scene_accuracy_m, status, created_at)
     VALUES (?, 'emergency', 'general', 1, 0.3476, 32.5825, 20, ?, NOW())`,
    [clientId, status]
  );
  return r.insertId;
};

(async () => {
  const cleanup = [];
  try {
    console.log('\n=== FIX 1: §2.6 escalation attempt cap = 8 ===');
    ok('ESCALATION_MAX_ATTEMPTS constant is 8', constants.ESCALATION_MAX_ATTEMPTS === 8,
      `got ${constants.ESCALATION_MAX_ATTEMPTS}`);
    const workerSrc = fs.readFileSync(path.join(__dirname, 'src/workers/escalationWorker.js'), 'utf8');
    ok('escalationWorker uses ESCALATION_MAX_ATTEMPTS', workerSrc.includes('escalationLevel >= ESCALATION_MAX_ATTEMPTS'));
    ok('escalationWorker no longer hardcodes >= 5', !/escalationLevel\s*>=\s*5/.test(workerSrc));

    console.log('\n=== FIX 2: §F2 client cannot cancel after patient on board ===');
    // Use any existing client account
    const [client] = await db.query("SELECT id FROM users WHERE role = 'client' AND is_active = 1 LIMIT 1");
    if (!client) { console.log('  SKIP — no client user in DB to test with'); process.exit(fail ? 1 : 0); }
    const clientId = client.id;
    const [admin] = await db.query("SELECT id, tenant_id FROM users WHERE role IN ('hospital_admin','hospital_sysadmin') AND is_active = 1 LIMIT 1");

    // 2a. Client cancel during 'transporting' must be REJECTED
    const r1 = await insertRequest(clientId, 'transporting'); cleanup.push(r1);
    let threw = false, msg = '';
    try { await requestService.cancelRequest(r1, clientId, 'client', 'test'); }
    catch (e) { threw = true; msg = e.message; }
    ok('client cancel during transporting is rejected', threw, msg);
    ok('rejection message guides to dispatcher', /dispatcher|on board/i.test(msg));
    const [chk1] = await db.query('SELECT status FROM dispatch_requests WHERE id = ?', [r1]);
    ok('request stays transporting (not cancelled)', chk1.status === 'transporting', `status=${chk1.status}`);

    // 2b. Client CAN still cancel pre-pickup ('in_progress' = en route / at scene)
    const r2 = await insertRequest(clientId, 'in_progress'); cleanup.push(r2);
    let ok2 = true, err2 = '';
    try { await requestService.cancelRequest(r2, clientId, 'client', 'test'); }
    catch (e) { ok2 = false; err2 = e.message; }
    const [chk2] = await db.query('SELECT status FROM dispatch_requests WHERE id = ?', [r2]);
    ok('client CAN cancel pre-pickup (in_progress)', ok2 && chk2.status === 'cancelled', err2 || `status=${chk2.status}`);

    // 2c. Admin/staff CAN still stand down a transporting unit
    if (admin) {
      const r3 = await insertRequest(clientId, 'transporting'); cleanup.push(r3);
      let ok3 = true, err3 = '';
      try { await requestService.cancelRequest(r3, admin.id, 'hospital_admin', 'medical stand-down'); }
      catch (e) { ok3 = false; err3 = e.message; }
      const [chk3] = await db.query('SELECT status FROM dispatch_requests WHERE id = ?', [r3]);
      ok('admin CAN cancel a transporting request', ok3 && chk3.status === 'cancelled_admin', err3 || `status=${chk3.status}`);
    } else {
      console.log('  SKIP — no admin user to test staff override');
    }
  } catch (e) {
    fail++; console.log('  ERROR', e.message);
  } finally {
    for (const id of cleanup) { await db.query('DELETE FROM dispatch_requests WHERE id = ?', [id]).catch(() => {}); }
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
    process.exit(fail ? 1 : 0);
  }
})();
