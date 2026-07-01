#!/usr/bin/env node
/**
 * AMBULINK System Orchestrator — node start-all.js
 * v3.0.0
 *
 * Startup sequence (strict dependency order):
 *   1. Pre-flight checks   — .env files, node_modules, Firebase credentials, Maps key
 *   2. Force-kill          — kills any existing processes on ports 3000 / 5173 / 8081
 *   3. MySQL       (3306)  — kept running if already up; started via XAMPP if not
 *   4. Redis       (6379)  — kept running if already up; started if not
 *   5. Backend     (3000)  — always started fresh (picks up latest code changes)
 *        └─ HTTP health probe  GET /health  confirms MySQL + Redis + Firebase all live
 *   6. Web         (5173)  — always started fresh
 *   7. Metro       (8081)  — always started fresh; --reset-cache clears stale JS bundle
 *   8. Android             — gradlew assembleDebug → adb install -r → adb reverse → am start
 *
 * CLI flags (pass to start-all.bat or node start-all.js directly):
 *   --skip-build    Skip Gradle rebuild; launch app already installed on device
 *   --skip-android  Skip all Android steps (no build, install, or launch)
 *   --keep-running  Legacy v2.x mode: skip services that are already running
 *
 * Risk mitigations:
 *   RISK 1 — XAMPP conflict     : process-level mysqld.exe check before spawning
 *   RISK 2 — orphaned procs     : PID file + uncaughtException / unhandledRejection handlers
 *   RISK 3 — MySQL slow start   : 60 s timeout with 5 s progress ticks
 *   RISK 4 — ADB not ready      : explicit 'unauthorized' / 'offline' / 'none' handling
 *   RISK 5 — port not freed     : 2 s grace period after killing node services
 *   RISK 6 — Gradle build fail  : build errors surface before adb install step
 *   RISK 7 — self-kill          : port-kill skips orchestrator's own PID
 */

const { spawn, execSync, spawnSync } = require('child_process');
const path   = require('path');
const fs     = require('fs');
const net    = require('net');
const http   = require('http');

// ── CLI flags ─────────────────────────────────────────────────────────────────

const SKIP_BUILD   = process.argv.includes('--skip-build');
const SKIP_ANDROID = process.argv.includes('--skip-android');
const KEEP_RUNNING = process.argv.includes('--keep-running'); // legacy v2.x behavior

// ── paths ─────────────────────────────────────────────────────────────────────

const ROOT         = path.resolve(__dirname);
const BACKEND_DIR  = path.join(ROOT, 'backend');
const WEB_DIR      = path.join(ROOT, 'web');
const MOBILE_DIR   = path.join(ROOT, 'mobile');
const ANDROID_DIR  = path.join(MOBILE_DIR, 'android');
// build.gradle redirects output to C:/ambulink-build/app to avoid path-with-spaces issues
const APK_PATH     = 'C:\\ambulink-build\\app\\outputs\\apk\\debug\\app-debug.apk';
const PID_FILE     = path.join(ROOT, '.ambulink-pids.json');
const BACKEND_ENV  = path.join(BACKEND_DIR, '.env');
const BACKEND_LOGS = path.join(BACKEND_DIR, 'logs');

const MYSQL_EXE  = 'C:\\xampp\\mysql\\bin\\mysqld.exe';
const MYSQL_DATA = 'C:\\xampp\\mysql\\data';
const REDIS_EXE  = 'C:\\Redis\\redis-server.exe';
const REDIS_CONF = 'C:\\Redis\\redis.windows.conf';
const APP_PKG    = 'com.ambulink';

// ── timeout config — override via env vars ────────────────────────────────────

const MYSQL_WAIT          = parseInt(process.env.AMBULINK_MYSQL_WAIT_S          || '60')  * 1000;
const REDIS_WAIT          = parseInt(process.env.AMBULINK_REDIS_WAIT_S          || '20')  * 1000;
const BACKEND_WAIT        = parseInt(process.env.AMBULINK_BACKEND_WAIT_S        || '60')  * 1000;
const BACKEND_HEALTH_WAIT = parseInt(process.env.AMBULINK_BACKEND_HEALTH_WAIT_S || '30')  * 1000;
const WEB_WAIT            = parseInt(process.env.AMBULINK_WEB_WAIT_S            || '30')  * 1000;
const METRO_WAIT          = parseInt(process.env.AMBULINK_METRO_WAIT_S          || '60')  * 1000;
const GRADLE_TIMEOUT_MS   = parseInt(process.env.AMBULINK_GRADLE_TIMEOUT_M      || '15')  * 60 * 1000;

// ── ANSI color codes (Windows 10 v1511+ / any VT100 terminal) ────────────────

const C = {
  reset:  '\x1b[0m',
  bold:   '\x1b[1m',
  cyan:   '\x1b[36m',
  green:  '\x1b[32m',
  yellow: '\x1b[33m',
  red:    '\x1b[31m',
  gray:   '\x1b[90m',
};

// ── state ─────────────────────────────────────────────────────────────────────

const children = [];
let   pidStore = {};

// ── logging ───────────────────────────────────────────────────────────────────

function log(tag, msg, level = 'info') {
  const ts = new Date().toLocaleTimeString();
  const col = { info: C.cyan, ok: C.green, warn: C.yellow, error: C.red }[level] || C.cyan;
  console.log(`${C.gray}[${ts}]${C.reset} ${col}[${tag}]${C.reset} ${msg}`);
}

// ── network helpers ───────────────────────────────────────────────────────────

function isPortOpen(port) {
  return new Promise((resolve) => {
    const s = new net.Socket();
    s.setTimeout(800);
    s.connect(port, '127.0.0.1', () => { s.destroy(); resolve(true); });
    s.on('error',   () => resolve(false));
    s.on('timeout', () => { s.destroy(); resolve(false); });
  });
}

function waitForPort(port, label, maxWaitMs) {
  const start = Date.now();
  let ticks = 0;
  return new Promise((resolve, reject) => {
    const check = async () => {
      if (await isPortOpen(port)) {
        log(label, `ready on port ${port}`, 'ok');
        return resolve();
      }
      const elapsed = Date.now() - start;
      if (elapsed > maxWaitMs) {
        return reject(new Error(
          `${label} did not become ready on port ${port} within ${maxWaitMs / 1000}s. ` +
          `Ensure the executable exists and port ${port} is not blocked by a firewall.`
        ));
      }
      if (Math.floor(elapsed / 5000) > ticks) {
        ticks = Math.floor(elapsed / 5000);
        log(label, `waiting… (${Math.round(elapsed / 1000)}s elapsed)`, 'warn');
      }
      setTimeout(check, 1000);
    };
    check();
  });
}

function httpGet(url, timeoutMs = 3000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), timeoutMs);
    http.get(url, (res) => {
      clearTimeout(timer);
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try   { resolve({ code: res.statusCode, body: JSON.parse(data) }); }
        catch (_) { resolve({ code: res.statusCode, body: data }); }
      });
    }).on('error', (err) => { clearTimeout(timer); reject(err); });
  });
}

async function waitForBackendHealth(maxWaitMs) {
  const start = Date.now();
  let ticks = 0;
  while (true) {
    try {
      const res = await httpGet('http://localhost:3000/health', 2000);
      if (res.code === 200 && res.body && res.body.status === 'ok') {
        log('Backend', 'health probe OK — MySQL + Redis + Firebase all connected', 'ok');
        return;
      }
    } catch (_) {}

    const elapsed = Date.now() - start;
    if (elapsed > maxWaitMs) {
      throw new Error(
        `Backend health check timed out after ${maxWaitMs / 1000}s. ` +
        `Check backend/logs/ for MySQL, Redis, or Firebase connection errors.`
      );
    }
    if (Math.floor(elapsed / 5000) > ticks) {
      ticks = Math.floor(elapsed / 5000);
      log('Backend', `health probe waiting… (${Math.round(elapsed / 1000)}s elapsed)`, 'warn');
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
}

// ── process helpers ───────────────────────────────────────────────────────────

function isProcessRunning(exeName) {
  try {
    const out = execSync(
      `tasklist /FI "IMAGENAME eq ${exeName}" /NH /FO CSV`,
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }
    );
    return out.includes(exeName);
  } catch (_) {
    return false;
  }
}

function savePids() {
  try { fs.writeFileSync(PID_FILE, JSON.stringify(pidStore, null, 2)); } catch (_) {}
}

function clearPidFile() {
  try { fs.unlinkSync(PID_FILE); } catch (_) {}
}

function spawnService(label, cmd, args, cwd, env = {}) {
  log(label, `starting → ${cmd} ${args.slice(0, 3).join(' ')}…`);
  const proc = spawn(cmd, args, {
    cwd,
    env:   { ...process.env, ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: process.platform === 'win32',
  });
  children.push({ label, proc });

  pidStore[label] = proc.pid;
  savePids();

  proc.stdout.on('data', (d) => process.stdout.write(`${C.gray}[${label}]${C.reset} ${d}`));
  proc.stderr.on('data', (d) => process.stderr.write(`${C.gray}[${label}]${C.reset} ${d}`));
  proc.on('exit', (code) => {
    delete pidStore[label];
    savePids();
    if (code !== 0 && code !== null) log(label, `exited with code ${code}`, 'error');
  });
  return proc;
}

async function killChildren(reason = 'shutdown') {
  log('orchestrator', `${reason} — stopping all owned services…`, 'warn');
  for (const { label, proc } of children) {
    try { proc.kill('SIGTERM'); log(label, 'SIGTERM sent', 'warn'); } catch (_) {}
  }
  await new Promise((r) => setTimeout(r, 3000));
  for (const { label, proc } of children) {
    try { proc.kill('SIGKILL'); } catch (_) {}
    if (process.platform === 'win32' && pidStore[label]) {
      try { execSync(`taskkill /F /PID ${pidStore[label]} /T`, { stdio: 'ignore' }); } catch (_) {}
    }
  }
  clearPidFile();
  log('orchestrator', 'all services stopped.', 'ok');
}

// ── force-kill existing services ──────────────────────────────────────────────

/**
 * Kills any process LISTENING on the given port using Windows netstat.
 * Skips PID 0 and the orchestrator's own PID to prevent self-termination.
 */
function killPortProcesses(port) {
  if (process.platform !== 'win32') return;
  try {
    const out = execSync('netstat -ano', { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const pids = new Set();
    for (const line of out.split('\n')) {
      const parts = line.trim().split(/\s+/);
      // Format: Proto  LocalAddr  ForeignAddr  State  PID
      if (parts.length >= 5 && parts[3] === 'LISTENING' && parts[1].endsWith(`:${port}`)) {
        pids.add(parts[4]);
      }
    }
    let killed = false;
    for (const pid of pids) {
      if (!pid || pid === '0' || parseInt(pid) === process.pid) continue;
      try {
        execSync(`taskkill /F /PID ${pid} /T`, { stdio: 'ignore' });
        log('cleanup', `killed PID ${pid} on port ${port}`, 'warn');
        killed = true;
      } catch (_) {}
    }
    if (!killed) log('cleanup', `port ${port} was clear`);
  } catch (_) {}
}

/**
 * Kills existing Backend (3000), Web (5173), Metro (8081) so they restart fresh.
 * MySQL (3306) and Redis (6379) are intentionally left running — restarting them
 * is slow and unnecessary for code changes.
 */
async function forceKillExistingServices() {
  log('cleanup', 'killing existing Backend / Web / Metro processes…', 'warn');
  killPortProcesses(3000);
  killPortProcesses(5173);
  killPortProcesses(8081);
  // Give the OS time to release the ports before we re-bind
  await new Promise((r) => setTimeout(r, 2000));
  log('cleanup', 'ports 3000 / 5173 / 8081 cleared', 'ok');
}

// ── pre-flight checks ─────────────────────────────────────────────────────────

function parseEnvKey(content, key) {
  const match = content.match(new RegExp(`^${key}=(.+)$`, 'm'));
  return match ? match[1].trim().replace(/^["']|["']$/g, '') : null;
}

async function preFlightChecks() {
  log('pre-flight', 'running checks…');
  const errors   = [];
  const warnings = [];

  // Required .env files
  if (!fs.existsSync(BACKEND_ENV)) {
    errors.push('backend/.env not found — copy backend/.env.example and fill in all required keys');
  }
  if (!fs.existsSync(path.join(WEB_DIR, '.env'))) {
    warnings.push('web/.env not found — web dashboard will not connect to Firebase or the backend');
  }

  // node_modules presence
  if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
    errors.push('backend/node_modules missing — run:  cd backend && npm install');
  }
  if (!fs.existsSync(path.join(WEB_DIR, 'node_modules'))) {
    errors.push('web/node_modules missing — run:  cd web && npm install');
  }
  if (!fs.existsSync(path.join(MOBILE_DIR, 'node_modules'))) {
    warnings.push('mobile/node_modules missing — Metro bundler will fail  (run: cd mobile && npm install)');
  }

  // backend/logs — create if absent
  if (!fs.existsSync(BACKEND_LOGS)) {
    try {
      fs.mkdirSync(BACKEND_LOGS, { recursive: true });
      log('pre-flight', 'created backend/logs/', 'ok');
    } catch (e) {
      warnings.push(`could not create backend/logs/: ${e.message}`);
    }
  }

  // Validate Firebase and Google Maps config
  let firebaseProjectId = null;
  let firebaseDbUrl     = null;
  let mapsKeyStatus     = 'not configured';

  if (fs.existsSync(BACKEND_ENV)) {
    const envContent = fs.readFileSync(BACKEND_ENV, 'utf8');

    const firebaseB64 = parseEnvKey(envContent, 'FIREBASE_SERVICE_ACCOUNT');
    if (!firebaseB64 || firebaseB64.length < 100) {
      errors.push(
        'FIREBASE_SERVICE_ACCOUNT in backend/.env is missing or too short — ' +
        'base64-encode the service account JSON from Firebase console'
      );
    } else {
      try {
        const sa = JSON.parse(Buffer.from(firebaseB64, 'base64').toString('utf-8'));
        firebaseProjectId = sa.project_id || '(unknown)';
        log('pre-flight', `Firebase project: ${C.green}${firebaseProjectId}${C.reset}`, 'ok');
      } catch (_) {
        warnings.push('FIREBASE_SERVICE_ACCOUNT could not be decoded — verify base64-encoded service account JSON');
      }
    }

    firebaseDbUrl = parseEnvKey(envContent, 'FIREBASE_DATABASE_URL');
    if (!firebaseDbUrl || !firebaseDbUrl.startsWith('https://')) {
      errors.push('FIREBASE_DATABASE_URL in backend/.env is missing or invalid — must be https://<project>-default-rtdb.firebaseio.com');
    } else {
      log('pre-flight', `Firebase RTDB: ${C.green}${firebaseDbUrl}${C.reset}`, 'ok');
    }

    const mapsKey = parseEnvKey(envContent, 'GOOGLE_MAPS_API_KEY');
    if (!mapsKey || mapsKey.toUpperCase().includes('PLACEHOLDER') || mapsKey.length < 10) {
      warnings.push('GOOGLE_MAPS_API_KEY in backend/.env looks like a placeholder — distance-matrix will fall back to haversine');
      mapsKeyStatus = 'placeholder / missing';
    } else {
      mapsKeyStatus = `${mapsKey.slice(0, 8)}…${mapsKey.slice(-4)}  (configured)`;
      log('pre-flight', `Google Maps API key: ${C.green}configured${C.reset}`, 'ok');
    }
  }

  // Service executable paths
  if (!fs.existsSync(MYSQL_EXE)) {
    warnings.push(`mysqld.exe not found at ${MYSQL_EXE} — update MYSQL_EXE in start-all.js if MySQL is installed elsewhere`);
  }
  if (!fs.existsSync(REDIS_EXE)) {
    warnings.push(`redis-server.exe not found at ${REDIS_EXE} — update REDIS_EXE in start-all.js`);
  }

  // Gradle wrapper check
  if (!SKIP_ANDROID && !SKIP_BUILD && !fs.existsSync(path.join(ANDROID_DIR, 'gradlew.bat'))) {
    warnings.push('mobile/android/gradlew.bat not found — Android build will be skipped automatically');
  }

  for (const w of warnings) log('pre-flight', `WARN  ${w}`, 'warn');
  if (errors.length > 0) {
    for (const e of errors) log('pre-flight', `ERROR ${e}`, 'error');
    throw new Error(`Pre-flight failed with ${errors.length} error(s). Fix the issues above and retry.`);
  }

  log('pre-flight', 'all checks passed', 'ok');
  return { firebaseProjectId, firebaseDbUrl, mapsKeyStatus };
}

// ── service starters ──────────────────────────────────────────────────────────

async function startMySQL() {
  if (isProcessRunning('mysqld.exe')) {
    log('MySQL', 'mysqld.exe already running — attaching', 'ok');
    return;
  }
  if (await isPortOpen(3306)) {
    log('MySQL', 'port 3306 already in use — attaching', 'ok');
    return;
  }
  spawnService('MySQL', MYSQL_EXE, [`--datadir=${MYSQL_DATA}`, '--port=3306', '--console'], 'C:\\xampp\\mysql\\bin');
  await waitForPort(3306, 'MySQL', MYSQL_WAIT);
}

async function startRedis() {
  if (isProcessRunning('redis-server.exe')) {
    log('Redis', 'redis-server.exe already running — attaching', 'ok');
    return;
  }
  if (await isPortOpen(6379)) {
    log('Redis', 'port 6379 already in use — attaching', 'ok');
    return;
  }
  spawnService('Redis', REDIS_EXE, [REDIS_CONF], 'C:\\Redis');
  await waitForPort(6379, 'Redis', REDIS_WAIT);
}

async function startBackend() {
  if (KEEP_RUNNING && await isPortOpen(3000)) {
    log('Backend', 'port 3000 open — attaching (--keep-running)', 'ok');
    try { await waitForBackendHealth(10000); } catch (_) {
      log('Backend', 'health probe failed — it may not be the AMBULINK backend', 'warn');
    }
    return;
  }
  spawnService('Backend', 'node', ['src/server.js'], BACKEND_DIR);
  await waitForPort(3000, 'Backend', BACKEND_WAIT);
  await waitForBackendHealth(BACKEND_HEALTH_WAIT);
}

async function startWebDashboard() {
  if (KEEP_RUNNING && await isPortOpen(5173)) {
    log('Web', 'already running on port 5173 — skipping (--keep-running)', 'ok');
    return;
  }
  spawnService('Web', 'npx', ['vite', '--host', '0.0.0.0'], WEB_DIR);
  await waitForPort(5173, 'Web', WEB_WAIT);
}

async function startMetro() {
  if (KEEP_RUNNING && await isPortOpen(8081)) {
    log('Metro', 'already running on port 8081 — skipping (--keep-running)', 'ok');
    return;
  }
  // --reset-cache: clears the Metro transform cache so JS changes are picked up
  spawnService('Metro', 'node', ['node_modules/react-native/cli.js', 'start', '--port', '8081', '--reset-cache'], MOBILE_DIR);
  await waitForPort(8081, 'Metro', METRO_WAIT);
}

// ── Android / ADB ─────────────────────────────────────────────────────────────

function adbDeviceState() {
  try {
    const out   = execSync('adb devices', { encoding: 'utf8' });
    const lines = out.split('\n').filter((l) => l.includes('\t'));
    if (lines.length === 0)                              return 'none';
    if (lines.some((l) => l.includes('\tdevice')))       return 'device';
    if (lines.some((l) => l.includes('\tunauthorized'))) return 'unauthorized';
    if (lines.some((l) => l.includes('\toffline')))      return 'offline';
    return 'none';
  } catch (_) {
    return 'none';
  }
}

/**
 * Runs Gradle assembleDebug synchronously — blocks until done.
 * Gradle output streams directly to the terminal so you can watch progress.
 * --daemon:       reuses an existing Gradle daemon for faster subsequent builds.
 * --build-cache:  skips tasks whose inputs+outputs haven't changed.
 */
function buildApk() {
  log('Android', `${C.yellow}Building APK — this may take 3-10 minutes on the first run…${C.reset}`);
  log('Android', `Gradle output follows. ${C.gray}(timeout: ${GRADLE_TIMEOUT_MS / 60000} min — set AMBULINK_GRADLE_TIMEOUT_M to change)${C.reset}`);
  console.log();

  const result = spawnSync('gradlew.bat', ['assembleDebug', '--daemon', '--build-cache'], {
    cwd:     ANDROID_DIR,
    stdio:   'inherit',   // Gradle output streams directly to the terminal
    shell:   true,
    timeout: GRADLE_TIMEOUT_MS,
  });

  console.log();

  if (result.error) {
    if (result.error.code === 'ETIMEDOUT') {
      throw new Error(`Gradle build timed out after ${GRADLE_TIMEOUT_MS / 60000} minutes — increase AMBULINK_GRADLE_TIMEOUT_M`);
    }
    throw new Error(`Gradle build error: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`Gradle build FAILED (exit code ${result.status}) — check the output above for errors`);
  }
  if (!fs.existsSync(APK_PATH)) {
    throw new Error(`APK not found after build: ${APK_PATH}`);
  }

  log('Android', `APK built: ${C.gray}${APK_PATH}${C.reset}`, 'ok');
  return APK_PATH;
}

function installApk(apkPath) {
  log('Android', 'Installing APK on device (adb install -r)…');

  const result = spawnSync('adb', ['install', '-r', apkPath], {
    stdio:   'inherit',
    timeout: 2 * 60 * 1000,
  });

  if (result.error) throw new Error(`adb install error: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`adb install FAILED (exit code ${result.status})`);

  log('Android', 'APK installed successfully', 'ok');
}

function launchApp() {
  try {
    // adb reverse lets the device reach localhost:<port> on the host machine.
    // Covers: REST API (3000), WebSocket (3000), Metro bundler HMR (8081).
    execSync('adb reverse tcp:3000 tcp:3000', { stdio: 'ignore' });
    execSync('adb reverse tcp:8081 tcp:8081', { stdio: 'ignore' });
    execSync(`adb shell am start -n ${APP_PKG}/.MainActivity`, { stdio: 'ignore' });
    log('Android', `launched ${APP_PKG} — ports 3000 + 8081 reversed to host`, 'ok');
  } catch (err) {
    log('Android', `launch failed: ${err.message}`, 'warn');
    log('Android', 'the app may already be on-screen — check your device', 'warn');
  }
}

async function handleAndroid() {
  if (SKIP_ANDROID) {
    log('Android', 'skipped (--skip-android)', 'warn');
    return;
  }

  const state = adbDeviceState();
  if (state === 'none') {
    log('Android', 'no device detected — skipping build / install / launch', 'warn');
    log('Android', 'connect your phone via USB and re-run to install the updated APK', 'warn');
    return;
  }
  if (state === 'unauthorized') {
    log('Android', 'device UNAUTHORIZED — tap "Allow USB debugging" on your phone, then retry', 'warn');
    return;
  }
  if (state === 'offline') {
    log('Android', 'device OFFLINE — unlock screen and check USB cable, then retry', 'warn');
    return;
  }

  if (SKIP_BUILD) {
    log('Android', '--skip-build: launching existing APK without rebuilding');
    launchApp();
    return;
  }

  // Check gradlew.bat is present before attempting build
  if (!fs.existsSync(path.join(ANDROID_DIR, 'gradlew.bat'))) {
    log('Android', 'gradlew.bat not found — skipping build; launch only', 'warn');
    launchApp();
    return;
  }

  // Full rebuild → install → launch
  const apkPath = buildApk();
  installApk(apkPath);
  launchApp();
}

// ── crash + signal handlers ───────────────────────────────────────────────────

process.on('uncaughtException', async (err) => {
  log('orchestrator', `uncaughtException: ${err.message}`, 'error');
  await killChildren('crash');
  process.exit(1);
});

process.on('unhandledRejection', async (reason) => {
  log('orchestrator', `unhandledRejection: ${reason}`, 'error');
  await killChildren('crash');
  process.exit(1);
});

// ── main ──────────────────────────────────────────────────────────────────────

async function main() {
  console.log(`\n${C.bold}${C.cyan}  AMBULINK System Orchestrator  |  v3.0.0${C.reset}`);
  if (SKIP_BUILD)   console.log(`  ${C.yellow}Mode: --skip-build   (no Gradle rebuild — launches existing APK on device)${C.reset}`);
  if (SKIP_ANDROID) console.log(`  ${C.yellow}Mode: --skip-android (all Android steps skipped)${C.reset}`);
  if (KEEP_RUNNING) console.log(`  ${C.yellow}Mode: --keep-running (legacy: skip already-running services)${C.reset}`);
  console.log();

  process.on('SIGINT',  async () => { await killChildren('SIGINT');  process.exit(0); });
  process.on('SIGTERM', async () => { await killChildren('SIGTERM'); process.exit(0); });

  let meta = { firebaseProjectId: null, firebaseDbUrl: null, mapsKeyStatus: 'unknown' };

  try {
    meta = await preFlightChecks();

    // Kill existing Node services so they pick up the latest code.
    // MySQL and Redis are intentionally left running.
    if (!KEEP_RUNNING) {
      await forceKillExistingServices();
    }

    await startMySQL();
    await startRedis();
    await startBackend();      // always fresh — forceKill already freed port 3000
    await startWebDashboard(); // always fresh — forceKill already freed port 5173
    await startMetro();        // always fresh + --reset-cache — forceKill freed port 8081

    // Android: build → install → launch (last; longest step)
    await handleAndroid();

    const fbProject = meta.firebaseProjectId || 'see FIREBASE_SERVICE_ACCOUNT';
    const fbDbUrl   = meta.firebaseDbUrl     || 'see FIREBASE_DATABASE_URL';

    console.log(`\n${C.bold}${C.green}  All services started.${C.reset}  Press Ctrl+C to stop everything.\n`);

    console.log(`  ${C.bold}Infrastructure${C.reset}`);
    console.log(`    MySQL   →  localhost:3306`);
    console.log(`    Redis   →  localhost:6379  (dispatch state · BullMQ queues)`);

    console.log(`\n  ${C.bold}Backend API${C.reset}`);
    console.log(`    REST    →  http://localhost:3000/api/v1`);
    console.log(`    Health  →  http://localhost:3000/health`);
    console.log(`    WS      →  ws://localhost:3000`);
    console.log(`    BullMQ  →  escalation · retry · cleanup · health-check · report`);

    console.log(`\n  ${C.bold}Firebase${C.reset}`);
    console.log(`    Project →  ${fbProject}`);
    console.log(`    RTDB    →  ${fbDbUrl}`);
    console.log(`    FCM     →  push notifications via Firebase Cloud Messaging`);

    console.log(`\n  ${C.bold}External APIs${C.reset}`);
    console.log(`    Maps    →  Google Maps Distance Matrix  (${meta.mapsKeyStatus})`);
    console.log(`    SMS     →  Africa's Talking             (sandbox)`);
    console.log(`    MoMo    →  MTN Mobile Money             (sandbox)`);

    console.log(`\n  ${C.bold}Frontend${C.reset}`);
    console.log(`    Web     →  http://localhost:5173`);
    console.log(`    Metro   →  http://localhost:8081`);
    console.log(`    Android →  check your phone screen`);

    console.log(`\n  PIDs saved to ${C.gray}${PID_FILE}${C.reset}`);
    console.log(`  Stop:  ${C.yellow}stop-all.bat${C.reset}  or  ${C.yellow}stop-all.bat --kill-infra${C.reset}  (also stops MySQL + Redis)\n`);

  } catch (err) {
    log('orchestrator', `startup failed: ${err.message}`, 'error');
    await killChildren('startup failure');
    process.exit(1);
  }
}

main();
