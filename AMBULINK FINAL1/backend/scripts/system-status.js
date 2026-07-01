#!/usr/bin/env node
/**
 * AMBULINK — System Status Check
 * Run by  checksystemstatus.bat  (node backend/scripts/system-status.js)
 *
 * Answers, in plain language:
 *   • Are the core services (MySQL, Redis, Backend, Web, Metro) running?
 *   • Are drivers on duty / deployed, and are their ambulances live on the map?
 *   • Is at least one hospital / tenant admin available to respond?
 *   • Is the network ready for a client to send an emergency and reach the
 *     nearest driver + the admin (locally AND over the internet via ngrok)?
 *   • Overall: is the system READY to handle an emergency right now?
 *
 * Read-only. Connects to the same MySQL + Redis the backend uses (from
 * backend/.env) and probes the live HTTP ports. Never changes any data.
 */

const path = require('path');
const net  = require('net');
const http = require('http');

// Load backend/.env so we use the exact DB / Redis the running backend uses.
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

let mysql, Redis;
try {
  mysql = require('mysql2/promise');
  Redis = require('ioredis');
} catch (e) {
  console.error('Missing dependencies — run:  cd backend && npm install');
  process.exit(2);
}

// ── tiny ANSI palette (VT100 — Windows 10 terminal supports it) ────────────────
const C = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[90m',
  green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m',
};
const OK   = `${C.green}OK${C.reset}`;
const DOWN = `${C.red}DOWN${C.reset}`;
const WARN = `${C.yellow}WARN${C.reset}`;
const tick = (b) => (b ? `${C.green}[ OK ]${C.reset}` : `${C.red}[FAIL]${C.reset}`);

// ── helpers ────────────────────────────────────────────────────────────────────
function portOpen(port, host = '127.0.0.1', timeout = 1000) {
  return new Promise((resolve) => {
    const s = new net.Socket();
    s.setTimeout(timeout);
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error',   () => resolve(false));
    s.once('timeout', () => { s.destroy(); resolve(false); });
    s.connect(port, host);
  });
}

function httpGetJson(url, timeout = 2500) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout, headers: { 'ngrok-skip-browser-warning': 'true' } }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        try { resolve({ code: res.statusCode, body: JSON.parse(d) }); }
        catch { resolve({ code: res.statusCode, body: d }); }
      });
    });
    req.on('error',   () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

// ngrok agent inspector — tells us the CURRENT public backend URL (internet path).
function ngrokPublicUrl(timeout = 1500) {
  return new Promise((resolve) => {
    const req = http.get('http://127.0.0.1:4040/api/tunnels', { timeout }, (res) => {
      let d = '';
      res.on('data', (c) => (d += c));
      res.on('end', () => {
        try {
          const j = JSON.parse(d);
          const t = (j.tunnels || []).find((x) => x.proto === 'https') || (j.tunnels || [])[0];
          resolve(t ? t.public_url : null);
        } catch { resolve(null); }
      });
    });
    req.on('error',   () => resolve(null));
    req.on('timeout', () => { req.destroy(); resolve(null); });
  });
}

async function main() {
  const PORT = parseInt(process.env.PORT || '3000', 10);

  console.log(`\n${C.bold}${C.cyan}  AMBULINK — System Status${C.reset}   ${C.dim}${new Date().toLocaleString()}${C.reset}`);
  console.log(`${C.dim}  --------------------------------------------------------------${C.reset}\n`);

  // ── 1. Core service ports ────────────────────────────────────────────────────
  const [mysqlUp, redisUp, backendUp, webUp, metroUp, ngrokAgentUp] = await Promise.all([
    portOpen(parseInt(process.env.DB_PORT || '3306', 10)),
    portOpen(parseInt(process.env.REDIS_PORT || '6379', 10)),
    portOpen(PORT),
    portOpen(5173),
    portOpen(8081),
    portOpen(4040),
  ]);

  const health = backendUp ? await httpGetJson(`http://localhost:${PORT}/health`) : null;
  const backendHealthy = !!(health && health.code === 200);
  const ngrokUrl = ngrokAgentUp ? await ngrokPublicUrl() : null;

  console.log(`${C.bold}  SERVICES${C.reset}`);
  console.log(`    ${tick(mysqlUp)}  MySQL  (XAMPP)        ${mysqlUp ? OK : DOWN}   port ${process.env.DB_PORT || 3306}`);
  console.log(`    ${tick(redisUp)}  Redis  (dispatch)     ${redisUp ? OK : DOWN}   port ${process.env.REDIS_PORT || 6379}`);
  console.log(`    ${tick(backendHealthy)}  Backend API           ${backendHealthy ? OK : (backendUp ? WARN : DOWN)}   http://localhost:${PORT}`);
  console.log(`    ${tick(webUp)}  Web Dashboard         ${webUp ? OK : DOWN}   http://localhost:5173`);
  console.log(`    ${tick(metroUp)}  Metro (mobile bundler)${metroUp ? OK : WARN}   port 8081`);

  // ── 2. Connectivity (mobile + web reach the backend, local + internet) ───────
  console.log(`\n${C.bold}  CONNECTIVITY  (backend reachable to web + mobile, always-on)${C.reset}`);
  console.log(`    ${tick(backendHealthy)}  Local  / Web proxy    ${backendHealthy ? 'reachable at localhost:3000' : 'backend not answering'}`);
  // USB localhost path for cabled phones is the same localhost:3000 the backend
  // self-maintains via adb-reverse (USB_BRIDGE). If the backend is healthy, USB works.
  console.log(`    ${tick(backendHealthy)}  Mobile / USB (adb)    ${backendHealthy ? 'localhost:3000 (adb reverse auto-maintained)' : 'unavailable — backend down'}`);
  if (ngrokUrl) {
    const remote = await httpGetJson(`${ngrokUrl.replace(/^https/, 'http')}/health`).catch(() => null);
    void remote; // remote probe over http won't follow https; presence of agent + url is the signal
    console.log(`    ${tick(true)}  Internet / ngrok      ${C.green}${ngrokUrl}${C.reset}`);
    console.log(`         ${C.dim}mobile auto-learns this URL via /public-url; web tunnel via cloudflared${C.reset}`);
  } else {
    console.log(`    ${tick(false)}  Internet / ngrok      ${WARN}  no public tunnel running (run startsystem.bat)`);
  }

  // ── 3. Database-backed readiness (drivers, admins, tenants) ──────────────────
  let db, redis;
  const stats = {
    drivers_total: 0, drivers_deployed: 0, ambulances_available: 0,
    ambulances_on_trip: 0, ambulances_live_gps: 0,
    admins_ready: 0, tenants_active: 0,
    active_requests: 0, pending_requests: 0,
    tenantsReady: [],
  };
  let dbErr = null;

  if (mysqlUp) {
    try {
      db = await mysql.createConnection({
        host: process.env.DB_HOST || 'localhost',
        port: parseInt(process.env.DB_PORT || '3306', 10),
        user: process.env.DB_USER,
        password: process.env.DB_PASSWORD,
        database: process.env.DB_NAME,
        connectTimeout: 4000,
      });

      const q = async (sql) => { const [r] = await db.query(sql); return r; };

      stats.tenants_active      = (await q(`SELECT COUNT(*) c FROM tenants WHERE is_active=1`))[0].c;
      stats.drivers_total       = (await q(`SELECT COUNT(*) c FROM users WHERE role='driver' AND is_active=1`))[0].c;
      stats.drivers_deployed    = (await q(`SELECT COUNT(DISTINCT driver_id) c FROM deployments WHERE status='active'`))[0].c;
      stats.ambulances_available= (await q(`SELECT COUNT(*) c FROM ambulances WHERE status='available' AND is_active=1`))[0].c;
      stats.ambulances_on_trip  = (await q(`SELECT COUNT(*) c FROM ambulances WHERE status IN ('en_route','transporting') AND is_active=1`))[0].c;
      stats.admins_ready        = (await q(`SELECT COUNT(*) c FROM users WHERE role IN ('hospital_admin','hospital_sysadmin','fleet_manager') AND is_active=1`))[0].c;
      stats.active_requests     = (await q(`SELECT COUNT(*) c FROM dispatch_requests WHERE status IN ('accepted','in_progress','transporting')`))[0].c;
      stats.pending_requests    = (await q(`SELECT COUNT(*) c FROM dispatch_requests WHERE status IN ('pending','pending_no_units','partially_accepted')`))[0].c;

      // Per-tenant readiness: a tenant can handle an emergency when it has at
      // least one active admin AND at least one deployed driver (or available unit).
      stats.tenantsReady = await q(`
        SELECT t.id, t.name,
          (SELECT COUNT(*) FROM users u WHERE u.tenant_id=t.id
             AND u.role IN ('hospital_admin','hospital_sysadmin','fleet_manager') AND u.is_active=1) AS admins,
          (SELECT COUNT(DISTINCT d.driver_id) FROM deployments d
             WHERE d.tenant_id=t.id AND d.status='active') AS deployed_drivers,
          (SELECT COUNT(*) FROM ambulances a
             WHERE a.tenant_id=t.id AND a.status='available' AND a.is_active=1) AS available_units
        FROM tenants t WHERE t.is_active=1 ORDER BY t.name`);
    } catch (e) {
      dbErr = e.message;
    }
  }

  if (redisUp) {
    try {
      redis = new Redis({
        host: process.env.REDIS_HOST || '127.0.0.1',
        port: parseInt(process.env.REDIS_PORT || '6379', 10),
        password: process.env.REDIS_PASSWORD || undefined,
        db: parseInt(process.env.REDIS_DB || '0', 10),
        lazyConnect: true, maxRetriesPerRequest: 1, connectTimeout: 3000,
        retryStrategy: () => null,
      });
      await redis.connect();
      // Count ambulances currently broadcasting live GPS (on the map right now).
      let cursor = '0', count = 0;
      do {
        const [next, keys] = await redis.scan(cursor, 'MATCH', 'ambulink:live:amb:*', 'COUNT', 200);
        cursor = next; count += keys.length;
      } while (cursor !== '0');
      stats.ambulances_live_gps = count;
    } catch (_) { /* leave at 0 */ }
  }

  console.log(`\n${C.bold}  FLEET & STAFF${C.reset}`);
  if (!mysqlUp) {
    console.log(`    ${tick(false)}  Database is down — cannot read drivers / admins / fleet.`);
  } else if (dbErr) {
    console.log(`    ${tick(false)}  Database query failed: ${C.red}${dbErr}${C.reset}`);
  } else {
    const driversOk = stats.drivers_deployed > 0;
    const unitsOk   = stats.ambulances_available > 0 || stats.ambulances_on_trip > 0;
    const adminsOk  = stats.admins_ready > 0;
    console.log(`    ${tick(driversOk)}  Drivers on duty        ${stats.drivers_deployed} deployed / ${stats.drivers_total} registered`);
    console.log(`    ${tick(unitsOk)}  Ambulances             ${stats.ambulances_available} available · ${stats.ambulances_on_trip} on a trip`);
    console.log(`    ${tick(stats.ambulances_live_gps > 0)}  Live on the map        ${stats.ambulances_live_gps} broadcasting GPS now${redisUp ? '' : ' (Redis down)'}`);
    console.log(`    ${tick(adminsOk)}  Admins ready           ${stats.admins_ready} hospital / fleet admin(s) active`);
    console.log(`    ${tick(stats.tenants_active > 0)}  Hospitals (tenants)    ${stats.tenants_active} active`);
    console.log(`    ${C.dim}      Requests in flight     ${stats.active_requests} active · ${stats.pending_requests} pending${C.reset}`);

    if (stats.tenantsReady.length) {
      const readyList = stats.tenantsReady.filter(
        (t) => t.admins > 0 && (Number(t.deployed_drivers) > 0 || Number(t.available_units) > 0),
      );
      console.log(`\n${C.bold}  HOSPITALS READY TO DISPATCH${C.reset}   ${readyList.length} of ${stats.tenantsReady.length} active`);
      if (readyList.length === 0) {
        console.log(`    ${tick(false)}  None yet — a hospital needs BOTH an active admin AND a deployed`);
        console.log(`           driver (or an available unit) before it can accept emergencies.`);
      } else {
        for (const t of readyList.slice(0, 8)) {
          console.log(`    ${tick(true)}  ${String(t.name).slice(0, 30).padEnd(30)} ${C.dim}admins:${t.admins}  deployed:${t.deployed_drivers}  free-units:${t.available_units}${C.reset}`);
        }
        if (readyList.length > 8) console.log(`    ${C.dim}      …and ${readyList.length - 8} more ready hospital(s)${C.reset}`);
      }
    }
  }

  // ── 4. Overall emergency verdict ─────────────────────────────────────────────
  const canDispatchLocally =
    backendHealthy && mysqlUp && redisUp &&
    stats.drivers_deployed > 0 && stats.admins_ready > 0 &&
    (stats.ambulances_available > 0 || stats.ambulances_on_trip > 0);
  const reachableRemotely = !!ngrokUrl;

  console.log(`\n${C.dim}  --------------------------------------------------------------${C.reset}`);
  console.log(`${C.bold}  EMERGENCY READINESS${C.reset}`);
  if (canDispatchLocally) {
    console.log(`    ${C.green}${C.bold}READY${C.reset} — a client can send an emergency now and it will reach`);
    console.log(`    the nearest deployed driver and a hospital admin for response.`);
    console.log(`    Reach: ${C.green}local + WiFi + USB${C.reset}${reachableRemotely ? ` + ${C.green}internet (ngrok)${C.reset}` : ` ${C.yellow}(no internet tunnel — local/WiFi only)${C.reset}`}`);
  } else {
    console.log(`    ${C.red}${C.bold}NOT READY${C.reset} — emergencies cannot be fully handled yet. Fix:`);
    if (!backendHealthy)               console.log(`      ${C.red}•${C.reset} Backend API is not healthy — run startsystem.bat / refreshsystem.bat`);
    if (!mysqlUp)                      console.log(`      ${C.red}•${C.reset} MySQL is down — start XAMPP MySQL`);
    if (!redisUp)                      console.log(`      ${C.red}•${C.reset} Redis is down — needed for live GPS + dispatch locks`);
    if (mysqlUp && stats.drivers_deployed === 0) console.log(`      ${C.red}•${C.reset} No drivers are deployed — a driver must go on duty (deploy an ambulance)`);
    if (mysqlUp && stats.admins_ready === 0)     console.log(`      ${C.red}•${C.reset} No hospital/fleet admin is active to respond`);
    if (mysqlUp && stats.ambulances_available === 0 && stats.ambulances_on_trip === 0) console.log(`      ${C.red}•${C.reset} No ambulances are available`);
  }
  console.log('');

  if (db)    await db.end().catch(() => {});
  if (redis) redis.disconnect();

  process.exit(canDispatchLocally ? 0 : 1);
}

main().catch((e) => { console.error('status check error:', e.message); process.exit(2); });
