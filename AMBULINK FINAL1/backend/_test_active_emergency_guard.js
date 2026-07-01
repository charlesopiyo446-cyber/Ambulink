/**
 * Active-emergency guard regression.
 *
 * A client who fires SOS, waits, and re-taps must NOT create a second parallel
 * emergency. The server enforces exactly ONE open (non-terminal) emergency per
 * client; a re-fire returns the SAME request (deduplicated) and refreshes its
 * scene GPS. The guard self-clears once the prior request goes terminal.
 *
 * Verifies:
 *   1. First fire creates a new request.
 *   2. Immediate re-fire returns the SAME id with deduplicated=true.
 *   3. Re-fire updates the live request's scene coordinates.
 *   4. Only ONE open emergency row exists for the client (no duplicate stacking).
 *   5. After the request goes terminal, a fresh fire creates a NEW request.
 *
 *   node _test_active_emergency_guard.js
 */
const db = require('./src/config/database');
const requestService = require('./src/services/request/requestService');

let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };

const TERMINAL = ['accepted', 'in_progress', 'transporting', 'completed', 'cancelled', 'cancelled_admin', 'failed'];
const openCount = async (clientId) => (await db.query(
  "SELECT COUNT(*) n FROM dispatch_requests WHERE client_id = ? AND request_type = 'emergency' AND status NOT IN (?)",
  [clientId, TERMINAL]))[0].n;

(async () => {
  // Pick any client account.
  const [client] = await db.query("SELECT id FROM users WHERE role = 'client' AND is_active = 1 ORDER BY id LIMIT 1");
  if (!client) { console.error('No client user found — seed one first.'); process.exit(1); }
  const clientId = client.id;
  console.log(`Using client #${clientId}`);

  // Clean slate: terminate any open emergencies + clear false-alarm suspension.
  await db.query(
    "UPDATE dispatch_requests SET status = 'cancelled' WHERE client_id = ? AND request_type = 'emergency' AND status NOT IN (?)",
    [clientId, TERMINAL]);
  await db.query('UPDATE users SET sos_suspended_until = NULL WHERE id = ?', [clientId]);

  const fire = (lat, lng) => requestService.createEmergencyRequest({
    clientId, scene_lat: lat, scene_lng: lng, scene_accuracy_m: 15, emergency_type: 'accident',
    ambulances_needed: 1, notes: 'guard-test', accuracy_degraded: false,
  });

  // 1. First fire
  const r1 = await fire(2.7892, 32.3175);
  ok('first fire creates a request', !!r1.id && !r1.deduplicated, `id=${r1.id}`);

  // 2. Immediate re-fire → same id, deduplicated
  const r2 = await fire(2.7999, 32.3299);
  ok('re-fire returns SAME request id', r2.id === r1.id, `r1=${r1.id} r2=${r2.id}`);
  ok('re-fire flagged deduplicated', r2.deduplicated === true);

  // 3. Re-fire refreshed the scene coords
  const [row] = await db.query('SELECT scene_lat, scene_lng FROM dispatch_requests WHERE id = ?', [r1.id]);
  ok('re-fire refreshed scene GPS to latest fix',
    Math.abs(Number(row.scene_lat) - 2.7999) < 1e-4 && Math.abs(Number(row.scene_lng) - 32.3299) < 1e-4,
    `(${row.scene_lat},${row.scene_lng})`);

  // 4. Exactly one open emergency
  const cnt = await openCount(clientId);
  ok('exactly ONE open emergency (no duplicate stacking)', cnt === 1, `open=${cnt}`);

  // 5. After terminal, a fresh fire creates a NEW request
  await db.query("UPDATE dispatch_requests SET status = 'completed' WHERE id = ?", [r1.id]);
  const r3 = await fire(2.7892, 32.3175);
  ok('fresh fire after terminal creates a NEW request', r3.id !== r1.id && !r3.deduplicated, `id=${r3.id}`);

  // Cleanup
  await db.query("UPDATE dispatch_requests SET status = 'cancelled' WHERE id IN (?, ?)", [r1.id, r3.id]);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('ERR:', e.message); process.exit(1); });
