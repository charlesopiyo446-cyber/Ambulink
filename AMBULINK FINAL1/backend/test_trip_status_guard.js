/**
 * Trip-status authorization guard: a driver may advance trip status ONLY on an
 * accepted / in-trip assignment. A 'notified' (never confirmed) or 'escalated'
 * (reassigned to another unit) assignment must NOT be advanceable — otherwise a
 * stale assignment could be resurrected out of band and corrupt the request state.
 */
const db = require('./src/config/database');
const requestService = require('./src/services/request/requestService');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? ' — ' + extra : ''}`); c ? pass++ : fail++; };
const threw = async (fn) => { try { await fn(); return null; } catch (e) { return e.message; } };

(async () => {
  let reqId = null, ambId = null;
  try {
    const [client] = await db.query("SELECT id FROM users WHERE role='client' AND is_active=1 LIMIT 1");
    const [driver] = await db.query("SELECT id FROM users WHERE role='driver' AND is_active=1 LIMIT 1");
    const [amb] = await db.query("SELECT id, tenant_id FROM ambulances WHERE is_active=1 LIMIT 1");
    if (!client || !driver || !amb) { console.log('  SKIP — missing fixtures'); process.exit(0); }
    ambId = amb.id;

    const r = await db.query(
      `INSERT INTO dispatch_requests (client_id, request_type, emergency_type, ambulances_needed, scene_lat, scene_lng, scene_accuracy_m, status, created_at)
       VALUES (?, 'emergency','general',1,0.347,32.582,15,'pending',NOW())`, [client.id]);
    reqId = r.insertId;

    const mkAssignment = async (status) => {
      await db.query('DELETE FROM dispatch_assignments WHERE request_id=?', [reqId]);
      await db.query(
        `INSERT INTO dispatch_assignments (request_id, ambulance_id, driver_id, tenant_id, status, notified_at, escalation_level)
         VALUES (?,?,?,?,?,NOW(),1)`, [reqId, ambId, driver.id, amb.tenant_id, status]);
    };

    // 1. 'notified' (never confirmed) → cannot advance trip status
    await mkAssignment('notified');
    ok('notified assignment CANNOT be advanced', !!(await threw(() => requestService.updateDriverStatus(reqId, driver.id, 'on_scene'))));

    // 2. 'escalated' (reassigned away) → cannot advance trip status
    await mkAssignment('escalated');
    ok('escalated assignment CANNOT be advanced', !!(await threw(() => requestService.updateDriverStatus(reqId, driver.id, 'on_scene'))));

    // 3. 'accepted' → CAN advance
    await mkAssignment('accepted');
    const err3 = await threw(() => requestService.updateDriverStatus(reqId, driver.id, 'on_scene'));
    const [a3] = await db.query('SELECT status FROM dispatch_assignments WHERE request_id=?', [reqId]);
    ok('accepted assignment CAN advance to on_scene', err3 === null && a3.status === 'on_scene', err3 || `status=${a3.status}`);

  } catch (e) {
    fail++; console.log('  ERROR', e.message);
  } finally {
    if (reqId) await db.query('DELETE FROM dispatch_requests WHERE id=?', [reqId]).catch(() => {});
    if (ambId) await db.query("UPDATE ambulances SET status='offline' WHERE id=? AND status='en_route'", [ambId]).catch(() => {});
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
    process.exit(fail ? 1 : 0);
  }
})();
