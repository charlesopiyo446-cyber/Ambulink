// Operational "fresh slate" reset — NON-destructive.
//  • Cancels any open/active/stale dispatch_requests (active trips) — status change only.
//  • Supersedes their open assignments (status change only).
//  • Resets ambulances stuck en_route/on_scene/transporting back to 'available'.
//  • Releases leftover Redis dispatch + ambulance locks (transient runtime keys) so the
//    freed units are immediately dispatchable for REAL work.
// Does NOT delete any row, does NOT touch users/tenants/ambulance master data, and does
// NOT end deployments (drivers stay on-duty; ending them risks the undeploy desync).
const db = require('./src/config/database');
const redis = require('./src/config/redis');
const { REDIS_KEYS } = require('./src/config/constants');

const NON_TERMINAL = ['completed', 'cancelled', 'cancelled_admin', 'failed'];

const delByPattern = async (pattern) => {
  let cursor = '0', n = 0;
  do {
    const [next, keys] = await redis.scan(cursor, pattern, 200);
    cursor = next;
    for (const k of keys) { await redis.client.del(k).catch(() => {}); n++; }
  } while (cursor !== '0');
  return n;
};

(async () => {
  // ---- snapshot BEFORE ----
  const openBefore = await db.query(
    `SELECT id, status, request_type, client_id FROM dispatch_requests
     WHERE status NOT IN (${NON_TERMINAL.map(() => '?').join(',')}) ORDER BY id`, NON_TERMINAL);
  const stuckBefore = await db.query(
    "SELECT id, plate_number, status FROM ambulances WHERE status IN ('en_route','on_scene','transporting') AND is_active = 1");
  console.log(`BEFORE: ${openBefore.length} open request(s), ${stuckBefore.length} ambulance(s) on a trip`);
  if (openBefore.length) console.table(openBefore);

  // ---- 1. supersede open assignments on those requests ----
  if (openBefore.length) {
    const ids = openBefore.map(r => r.id);
    const ph = ids.map(() => '?').join(',');
    await db.query(
      `UPDATE dispatch_assignments SET status = 'superseded'
       WHERE request_id IN (${ph}) AND status IN ('notified','pending_approval','accepted','en_route','on_scene','transporting')`, ids);
    // ---- 2. cancel the requests (status change only — no delete) ----
    const c = await db.query(
      `UPDATE dispatch_requests SET status = 'cancelled', updated_at = NOW() WHERE id IN (${ph})`, ids);
    console.log(`Cancelled ${c.affectedRows} active/stale request(s): ${ids.join(',')}`);
  }

  // ---- 3. free any ambulance stuck in a transient (on-trip) status ----
  const freed = await db.query(
    "UPDATE ambulances SET status = 'available' WHERE status IN ('en_route','on_scene','transporting') AND is_active = 1");
  console.log(`Reset ${freed.affectedRows} ambulance(s) back to 'available'`);

  // ---- 4. release leftover Redis dispatch + ambulance locks (transient) ----
  const lockN = await delByPattern(`${REDIS_KEYS.AMBULANCE_LOCK}*`);
  const dispN = await delByPattern(`${REDIS_KEYS.DISPATCH_LOCK}*`);
  console.log(`Released ${lockN} ambulance lock(s) + ${dispN} request lock(s)`);

  // ---- snapshot AFTER ----
  const openAfter = await db.query(
    `SELECT COUNT(*) c FROM dispatch_requests WHERE status NOT IN (${NON_TERMINAL.map(() => '?').join(',')})`, NON_TERMINAL);
  const stuckAfter = await db.query(
    "SELECT COUNT(*) c FROM ambulances WHERE status IN ('en_route','on_scene','transporting') AND is_active = 1");
  const deps = await db.query("SELECT COUNT(*) c FROM deployments WHERE status = 'active'");
  console.log(`\nAFTER: ${openAfter[0].c} open request(s), ${stuckAfter[0].c} on-trip ambulance(s), ${deps[0].c} active deployment(s) left intact`);
  console.log('System is operationally clean and ready for real work. No rows deleted; master data untouched.');
  process.exit(0);
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
