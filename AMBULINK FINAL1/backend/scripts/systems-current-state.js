/**
 * AMBULINK — Current System State  (run via systemscurrentstate.bat)
 * --------------------------------------------------------------------------
 * A point-in-time SNAPSHOT of every human/vehicle actor in the system, so a
 * tester can see "who is live right now" BEFORE running an emergency/booking
 * test. Reads the same sources the live system uses:
 *
 *   • Logged in  → a Redis session hash  ambulink:session:<userId>  (900 s TTL,
 *                  written at login). If it's gone, the session lapsed.
 *   • Driver deployed = an ACTIVE row in `deployments`. When a driver is
 *     deployed, the driver AND the ambulance are one on-duty unit — so a
 *     deployed driver with fresh GPS counts as an AVAILABLE AMBULANCE.
 *   • Ambulance GPS → Redis ambulink:live:amb:<ambulanceId> (lat/lng/ts).
 *   • Client GPS    → Redis ambulink:live:client:<clientId>.
 *   • Admin reachable = active admin who is NOT flagged Busy
 *     (ambulink:admin:busy:<userId>).
 *
 * Everything is printed as aligned tables grouped by ACTOR, with tenancy,
 * phone numbers and GPS — exactly what a test plan needs up front.
 */
const db = require('../src/config/database');
const redis = require('../src/config/redis');

// Dispatch treats GPS older than this (available state) as stale → not dispatchable.
const GPS_FRESH_S = 120;

const now = () => Math.floor(Date.now() / 1000);

// ── tiny ASCII table renderer ────────────────────────────────────────────────
function table(headers, rows) {
  if (rows.length === 0) { console.log('   (none)\n'); return; }
  const widths = headers.map((h, i) =>
    Math.max(String(h).length, ...rows.map(r => String(r[i] ?? '').length)));
  const sep = '+' + widths.map(w => '-'.repeat(w + 2)).join('+') + '+';
  const line = cells => '| ' + cells.map((c, i) => String(c ?? '').padEnd(widths[i])).join(' | ') + ' |';
  console.log(sep);
  console.log(line(headers));
  console.log(sep);
  rows.forEach(r => console.log(line(r)));
  console.log(sep + '\n');
}

const heading = (t) => console.log('\n' + '═'.repeat(78) + '\n  ' + t + '\n' + '═'.repeat(78));

// Redis helpers that never throw (so a Redis hiccup can't kill the snapshot)
const hgetall = async (k) => { try { return (await redis.hgetall(k)) || {}; } catch { return {}; } };
const getKey  = async (k) => { try { return await redis.get(k); } catch { return null; } };
const scan    = async (match) => {
  const found = [];
  try {
    let c = '0';
    do {
      const [next, keys] = await redis.client.scan(c, 'MATCH', match, 'COUNT', 300);
      c = next; found.push(...keys);
    } while (c !== '0');
  } catch { /* ignore */ }
  return found;
};

const gpsCell = (g) => {
  if (!g || !g.lat || !g.ts) return ['—', 'no GPS'];
  const age = now() - parseInt(g.ts, 10);
  const fresh = age <= GPS_FRESH_S ? 'LIVE' : 'STALE';
  return [`${Number(g.lat).toFixed(5)}, ${Number(g.lng).toFixed(5)}`, `${age}s ${fresh}`];
};

(async () => {
  console.log('\n  AMBULINK — CURRENT SYSTEM STATE   (' + new Date().toLocaleString() + ')');

  // Who is logged in? → the set of userIds that hold a live Redis session.
  const sessionKeys = await scan('ambulink:session:*');
  const loggedIn = new Set(sessionKeys.map(k => k.split(':').pop()).filter(x => /^\d+$/.test(x)));
  const isLoggedIn = (id) => (loggedIn.has(String(id)) ? 'YES' : 'no');

  // ── 1. ACTIVE AMBULANCE UNITS  (deployed driver = on-duty ambulance) ──────
  heading('1. AMBULANCE UNITS ON DUTY  (deployed driver + ambulance = one unit)');
  const deps = await db.query(
    `SELECT d.driver_id, u.full_name AS driver, u.phone AS driver_phone,
            d.ambulance_id, a.plate_number, a.model, a.status AS amb_status,
            a.insurance_expiry, a.fuel_level, t.name AS tenant, d.tenant_id,
            d.device_model, d.deployed_at
       FROM deployments d
       JOIN users u       ON u.id = d.driver_id
       JOIN ambulances a  ON a.id = d.ambulance_id
       LEFT JOIN tenants t ON t.id = d.tenant_id
      WHERE d.status = 'active'
      ORDER BY t.name, a.plate_number`);

  const unitRows = [];
  let availableUnits = 0;
  for (const d of deps) {
    const g = await hgetall(`ambulink:live:amb:${d.ambulance_id}`);
    const [coords, fresh] = gpsCell(g);
    const insOk = !d.insurance_expiry || new Date(d.insurance_expiry) >= new Date(new Date().toDateString());
    const inc = await db.query(
      `SELECT 1 FROM incident_reports WHERE ambulance_id=? AND severity IN('high','critical') AND resolution_status NOT IN('resolved','closed') LIMIT 1`,
      [d.ambulance_id]);
    const gpsFresh = g.ts && (now() - parseInt(g.ts, 10) <= GPS_FRESH_S);
    let available = 'YES', why = '';
    if (d.amb_status !== 'available') { available = 'no'; why = d.amb_status; }
    else if (!gpsFresh) { available = 'no'; why = 'GPS stale'; }
    else if (!insOk) { available = 'no'; why = 'insurance'; }
    else if (inc.length) { available = 'no'; why = 'incident'; }
    if (available === 'YES') availableUnits++;
    unitRows.push([
      `#${d.ambulance_id} ${d.plate_number}`, d.tenant || `tenant ${d.tenant_id}`,
      d.driver, d.driver_phone, isLoggedIn(d.driver_id),
      coords, fresh, available + (why ? ` (${why})` : ''),
    ]);
  }
  table(['Ambulance', 'Tenant', 'Driver', 'Driver phone', 'LoggedIn', 'GPS (lat,lng)', 'GPS age', 'AVAILABLE?'], unitRows);
  console.log(`   → ${deps.length} unit(s) deployed, ${availableUnits} dispatchable right now.\n`);

  // "Active" tenants = those actually in play (a deployed unit OR a logged-in user).
  // Idle test tenants are hidden from the admin/summary tables to keep the snapshot
  // readable; their totals are noted in the footer.
  const liTenantRows = loggedIn.size
    ? await db.query(`SELECT DISTINCT tenant_id FROM users WHERE tenant_id IS NOT NULL AND id IN (${[...loggedIn].map(() => '?').join(',')})`, [...loggedIn])
    : [];
  const activeTenantIds = new Set([...deps.map(d => d.tenant_id), ...liTenantRows.map(r => r.tenant_id)].filter(x => x != null));

  // ── 2. CLIENTS ────────────────────────────────────────────────────────────
  heading('2. CLIENTS  (logged-in clients + any with a live tracking GPS)');
  const clientGpsKeys = await scan('ambulink:live:client:*');
  const clientGpsIds = new Set(clientGpsKeys.map(k => k.split(':').pop()));
  const clientIds = new Set([...loggedIn, ...clientGpsIds]);
  let clientRows = [];
  if (clientIds.size) {
    const rows = await db.query(
      `SELECT u.id, u.full_name, u.phone, t.name AS tenant, u.tenant_id
         FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id
        WHERE u.role = 'client' AND u.id IN (${[...clientIds].map(() => '?').join(',')})`,
      [...clientIds]);
    for (const c of rows) {
      const g = await hgetall(`ambulink:live:client:${c.id}`);
      const [coords, fresh] = gpsCell(g);
      clientRows.push([`#${c.id}`, c.full_name, c.phone, c.tenant || `tenant ${c.tenant_id ?? '—'}`, isLoggedIn(c.id), coords, fresh]);
    }
  }
  table(['Client', 'Name', 'Phone', 'Tenant', 'LoggedIn', 'GPS (lat,lng)', 'GPS age'], clientRows);

  // ── 3. ADMINS & OPERATORS  (per tenant) ───────────────────────────────────
  heading('3. ADMINS & OPERATORS  (approval/dispatch authority, by tenant)');
  const ops = await db.query(
    `SELECT u.id, u.full_name, u.phone, u.role, t.name AS tenant, u.tenant_id
       FROM users u LEFT JOIN tenants t ON t.id = u.tenant_id
      WHERE u.role IN ('hospital_admin','hospital_sysadmin','fleet_manager','dispatcher','report_analyst','super_admin')
        AND u.is_active = 1
      ORDER BY t.name, FIELD(u.role,'super_admin','hospital_sysadmin','hospital_admin','fleet_manager','dispatcher','report_analyst')`);
  const opRows = [];
  for (const o of ops) {
    if (o.role !== 'super_admin' && !activeTenantIds.has(o.tenant_id)) continue; // active tenants only
    const busy = await getKey(`ambulink:admin:busy:${o.id}`);
    const li = isLoggedIn(o.id);
    const canApprove = ['hospital_admin', 'hospital_sysadmin'].includes(o.role);
    const reachable = canApprove ? (busy ? 'BUSY' : (li === 'YES' ? 'REACHABLE' : 'offline')) : '—';
    opRows.push([`#${o.id}`, o.full_name, o.role, o.tenant || `tenant ${o.tenant_id ?? '—'}`, o.phone, li, reachable]);
  }
  table(['User', 'Name', 'Role', 'Tenant', 'Phone', 'LoggedIn', 'Approver state'], opRows);
  console.log('   (Showing operators of ACTIVE tenants + super admins. Full roster: WORKING_CREDENTIALS.md)\n');

  // ── 4. SUMMARY PER TENANT ─────────────────────────────────────────────────
  heading('4. SUMMARY BY TENANT  (test-readiness at a glance)');
  const allTenants = await db.query('SELECT id, name FROM tenants ORDER BY name');
  const tenants = allTenants.filter(t => activeTenantIds.has(t.id));
  const sumRows = [];
  for (const t of tenants) {
    const deployed = deps.filter(d => d.tenant_id === t.id);
    let avail = 0;
    for (const d of deployed) {
      const g = await hgetall(`ambulink:live:amb:${d.ambulance_id}`);
      if (d.amb_status === 'available' && g.ts && (now() - parseInt(g.ts, 10) <= GPS_FRESH_S)) avail++;
    }
    const admins = ops.filter(o => o.tenant_id === t.id && ['hospital_admin', 'hospital_sysadmin'].includes(o.role));
    let reachable = 0;
    for (const a of admins) { const b = await getKey(`ambulink:admin:busy:${a.id}`); if (!b && loggedIn.has(String(a.id))) reachable++; }
    const ready = (avail > 0 && reachable > 0) ? 'READY' : (avail === 0 ? 'no unit' : 'no admin');
    sumRows.push([t.name, deployed.length, avail, admins.length, reachable, ready]);
  }
  table(['Tenant', 'Deployed', 'Avail units', 'Admins', 'Reachable', 'Emergency-ready?'], sumRows);
  console.log(`   (Showing ${tenants.length} ACTIVE of ${allTenants.length} total tenants — idle tenants omitted.)\n`);

  console.log('  Legend: AVAILABLE unit = deployed + status available + GPS LIVE(<' + GPS_FRESH_S + 's) + insured + no high/critical incident.');
  console.log('          Emergency-ready tenant = ≥1 available unit AND ≥1 reachable (logged-in, not-Busy) admin.\n');
  process.exit(0);
})().catch(e => { console.error('\n  Snapshot failed:', e.message); process.exit(1); });
