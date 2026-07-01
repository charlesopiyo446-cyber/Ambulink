/**
 * Scenario from the workflow spec (Phase 6 / §2.6) — cross-tenant re-approval.
 *
 * Tenant A's nearest unit was approved + notified, but the driver did NOT confirm
 * within 60 s and no other Tenant-A unit remains. The escalation worker then picks
 * the next-nearest unit, which belongs to a DIFFERENT tenant (Tenant B).
 *
 * EXPECTED: that cross-tenant unit must NOT go straight to its driver — it requires
 * a fresh APPROVE AMBULANCE RELEASE from Tenant B's admin (assignment state
 * 'pending_approval'). A same-tenant continuation needs NO re-approval ('notified').
 *
 * This drives dispatchEngine.dispatchToSpecificAmbulances — the exact function the
 * escalation worker calls once it has selected the next candidate — so it proves
 * the real decision logic without waiting out the 60 s timer.
 */
const db = require('./src/config/database');
const dispatchEngine = require('./src/services/dispatch/dispatchEngine');
const collisionGuard = require('./src/services/dispatch/collisionGuard');
const env = require('./src/config/env');

let pass = 0, fail = 0;
const ok = (n, c, extra = '') => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? ' — ' + extra : ''}`); c ? pass++ : fail++; };

const TENANT_A = 1, TENANT_B = 2;
const AMB_A2 = 2;   // a second Tenant-A unit (same tenant continuation)
const AMB_B  = 5;   // Tenant-B unit (cross-tenant)

(async () => {
  let reqId = null;
  const restore = [];
  try {
    ok('approval gate is ON (precondition)', env.features.emergencyApprovalGate === true);

    const [client] = await db.query("SELECT id FROM users WHERE role='client' AND is_active=1 LIMIT 1");
    const [adminA] = await db.query("SELECT id FROM users WHERE tenant_id=? AND role IN ('hospital_admin','hospital_sysadmin') AND is_active=1 LIMIT 1", [TENANT_A]);
    const [driver] = await db.query("SELECT id FROM users WHERE role='driver' AND is_active=1 LIMIT 1");
    if (!client || !adminA || !driver) { console.log('  SKIP — missing client/admin/driver fixtures'); process.exit(0); }

    // dispatch_assignments.driver_id is NOT NULL → ensure both candidate units have a
    // valid current_driver_id (restored afterwards).
    for (const amb of [AMB_A2, AMB_B]) {
      const [a] = await db.query('SELECT current_driver_id FROM ambulances WHERE id=?', [amb]);
      restore.push({ amb, driver: a ? a.current_driver_id : null });
      await db.query('UPDATE ambulances SET current_driver_id=? WHERE id=?', [driver.id, amb]);
    }

    // Emergency request from a client.
    const r = await db.query(
      `INSERT INTO dispatch_requests (client_id, request_type, emergency_type, ambulances_needed, scene_lat, scene_lng, scene_accuracy_m, status, created_at)
       VALUES (?, 'emergency','general',1,0.347,32.582,15,'pending',NOW())`, [client.id]);
    reqId = r.insertId;

    // Step 1 already happened: Tenant A admin approved the first unit (release recorded).
    await db.query('INSERT IGNORE INTO request_tenant_approvals (request_id, tenant_id, approved_by) VALUES (?,?,?)', [reqId, TENANT_A, adminA.id]);

    ok('Tenant A recorded as approved', (await dispatchEngine.isTenantApproved(reqId, TENANT_A)) === true);
    ok('Tenant B NOT approved', (await dispatchEngine.isTenantApproved(reqId, TENANT_B)) === false);

    // Clear any stale locks on the candidate units.
    await collisionGuard.releaseAmbulanceLock(AMB_B);
    await collisionGuard.releaseAmbulanceLock(AMB_A2);

    // === Escalation picks the cross-tenant (Tenant B) unit ===
    await dispatchEngine.dispatchToSpecificAmbulances(reqId, [{ id: AMB_B, tenant_id: TENANT_B }], 2);
    const [asnB] = await db.query(
      'SELECT status, tenant_id FROM dispatch_assignments WHERE request_id=? AND ambulance_id=? ORDER BY id DESC LIMIT 1',
      [reqId, AMB_B]);
    ok('cross-tenant unit → pending_approval (Tenant B admin approval REQUIRED)',
      !!asnB && asnB.status === 'pending_approval' && Number(asnB.tenant_id) === TENANT_B, JSON.stringify(asnB));

    // === Contrast: a same-tenant (Tenant A) continuation needs NO re-approval ===
    await dispatchEngine.dispatchToSpecificAmbulances(reqId, [{ id: AMB_A2, tenant_id: TENANT_A }], 3);
    const [asnA] = await db.query(
      'SELECT status, tenant_id FROM dispatch_assignments WHERE request_id=? AND ambulance_id=? ORDER BY id DESC LIMIT 1',
      [reqId, AMB_A2]);
    ok('same-tenant unit → notified (NO re-approval, straight to driver)',
      !!asnA && asnA.status === 'notified' && Number(asnA.tenant_id) === TENANT_A, JSON.stringify(asnA));

  } catch (e) {
    fail++; console.log('  ERROR', e.message);
  } finally {
    // cancel any escalation timers we created, then clean up
    if (reqId) {
      try {
        const rows = await db.query('SELECT bullmq_job_id FROM dispatch_assignments WHERE request_id=? AND bullmq_job_id IS NOT NULL', [reqId]);
        const em = require('./src/services/dispatch/escalationManager');
        for (const x of rows) await em.cancelEscalation(x.bullmq_job_id).catch(() => {});
      } catch (_) {}
      await db.query('DELETE FROM dispatch_requests WHERE id=?', [reqId]).catch(() => {}); // cascades assignments + approvals
    }
    await collisionGuard.releaseAmbulanceLock(AMB_B).catch(() => {});
    await collisionGuard.releaseAmbulanceLock(AMB_A2).catch(() => {});
    for (const x of restore) await db.query('UPDATE ambulances SET current_driver_id=? WHERE id=?', [x.driver, x.amb]).catch(() => {});
    console.log(`\n=== RESULT: ${pass} passed, ${fail} failed ===`);
    process.exit(fail ? 1 : 0);
  }
})();
