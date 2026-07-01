/**
 * AMBULINK USB Bridge — automatic ADB reverse tunnel maintainer
 * ============================================================================
 * Lets the mobile app reach this backend over a USB cable on `localhost:3000`,
 * automatically, on every server restart — no manual `adb reverse` ever needed.
 *
 * HOW IT WORKS
 *   Android's `adb reverse tcp:PORT tcp:PORT` makes the phone's localhost:PORT
 *   tunnel back to this PC's localhost:PORT over the USB cable. The mobile app
 *   already PREFERS `http://localhost:3000` (USB) and only falls back to WiFi
 *   when localhost doesn't answer (see mobile/src/config/serverConfig.ts).
 *
 *   The recurring "inaccessible after one successful connection" problem is that
 *   the reverse tunnel is set once by hand and then silently dropped whenever the
 *   phone sleeps, the USB re-enumerates, or the adb server restarts. Nothing puts
 *   it back, so localhost stops answering and the link dies.
 *
 *   This module fixes that for good: on startup AND every few seconds it
 *     1. detects every connected USB device,
 *     2. ensures `tcp:PORT` reverse is live on each (re-adding it if it vanished),
 *     3. logs USB ⇄ WiFi transitions.
 *   If no device is cabled (or adb isn't installed) it does nothing and the app
 *   transparently uses WiFi instead. USB first, WiFi automatically otherwise —
 *   on both ends.
 */

const { execFile, exec } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const logger = require('../config/logger');

// ── adb executable resolution ────────────────────────────────────────────────
// Prefer an absolute path (robust on Windows, where bare `adb` may not resolve
// via PATHEXT under execFile). Fall back to the PATH-resolved `adb` via a shell.
const resolveAdbPath = () => {
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const candidates = [];

  const sdkRoots = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    path.join(os.homedir(), 'AppData', 'Local', 'Android', 'Sdk'),       // Windows default
    path.join(os.homedir(), 'Library', 'Android', 'sdk'),                // macOS default
    path.join(os.homedir(), 'Android', 'Sdk'),                           // Linux default
  ].filter(Boolean);

  for (const root of sdkRoots) {
    candidates.push(path.join(root, 'platform-tools', exe));
  }

  for (const c of candidates) {
    try {
      if (fs.existsSync(c)) return { path: c, useShell: false };
    } catch { /* ignore */ }
  }

  // Last resort: rely on PATH. Use a shell so Windows resolves adb.exe via PATHEXT.
  return { path: 'adb', useShell: true };
};

let _adb = null;                  // { path, useShell }
let _timer = null;
let _hadDevice = false;           // last-known "any device cabled" state (for logging)
const _established = new Set();   // serials we've already confirmed reverse on

const PORT_DEFAULT = parseInt(process.env.PORT, 10) || 3000;
const INTERVAL_MS = parseInt(process.env.USB_BRIDGE_INTERVAL_MS, 10) || 5000;

// ── adb command runner ───────────────────────────────────────────────────────
const run = (args, timeoutMs = 8000) =>
  new Promise((resolve) => {
    const opts = { timeout: timeoutMs, windowsHide: true };
    const cb = (err, stdout) => resolve({ ok: !err, out: (stdout || '').toString() });
    if (_adb.useShell) {
      // Quote nothing risky: args here are all fixed literals + a device serial
      // that comes straight from `adb devices` (alphanumeric), so no injection.
      exec([_adb.path, ...args].join(' '), opts, cb);
    } else {
      execFile(_adb.path, args, opts, cb);
    }
  });

// Parse `adb devices` → list of serials in the ready 'device' state
// (skips 'offline', 'unauthorized', 'no permissions', etc.).
const getDevices = async () => {
  const { ok, out } = await run(['devices']);
  if (!ok) return [];
  return out
    .split(/\r?\n/)
    .slice(1)                       // drop "List of devices attached" header
    .map((l) => l.trim())
    .filter(Boolean)
    .map((l) => l.split(/\s+/))
    .filter((p) => p[1] === 'device')
    .map((p) => p[0]);
};

// Ensure `tcp:port` reverse is live on a device; (re)create it if missing.
// Returns 'added' if a new tunnel was created, 'present' if already up, null on error.
const ensureReverse = async (serial, port) => {
  const list = await run(['-s', serial, 'reverse', '--list']);
  if (!list.ok) return null;
  if (list.out.includes(`tcp:${port} tcp:${port}`) || list.out.includes(`tcp:${port}`)) {
    return 'present';
  }
  const add = await run(['-s', serial, 'reverse', `tcp:${port}`, `tcp:${port}`]);
  return add.ok ? 'added' : null;
};

// ── one maintenance pass ──────────────────────────────────────────────────────
const tick = async (port) => {
  let devices;
  try {
    devices = await getDevices();
  } catch {
    return; // adb hiccup — try again next interval
  }

  if (devices.length === 0) {
    if (_hadDevice) {
      logger.info('🔌 USB cable removed — mobile clients will connect over WiFi/LAN');
    }
    _hadDevice = false;
    _established.clear();
    return;
  }

  _hadDevice = true;
  for (const serial of devices) {
    const res = await ensureReverse(serial, port);
    if (res === 'added' || (res === 'present' && !_established.has(serial))) {
      _established.add(serial);
      logger.info(
        `🔌 USB device ${serial}: adb reverse tcp:${port} live — mobile localhost:${port} → backend over USB`,
      );
    }
  }

  // Forget serials that disconnected so a reconnect re-logs + re-verifies.
  for (const serial of [..._established]) {
    if (!devices.includes(serial)) _established.delete(serial);
  }
};

// ── public API ────────────────────────────────────────────────────────────────
/**
 * Start the USB bridge maintainer. Idempotent. No-ops cleanly when adb is
 * unavailable or no device is cabled, so it is always safe to call.
 *
 * @param {number} [port=PORT] backend port to tunnel (HTTP + WS share it)
 */
const startUsbBridge = (port = PORT_DEFAULT) => {
  if (_timer) return;

  if (String(process.env.USB_BRIDGE_ENABLED).toLowerCase() === 'false') {
    logger.info('USB bridge disabled via USB_BRIDGE_ENABLED=false — WiFi/LAN only');
    return;
  }

  _adb = resolveAdbPath();

  // Verify adb actually works before scheduling the loop.
  run(['version']).then(({ ok }) => {
    if (!ok) {
      logger.warn(
        'USB bridge: adb not found/working — mobile clients will use WiFi/LAN only. ' +
        '(Install Android platform-tools or set ANDROID_HOME to enable USB auto-connect.)',
      );
      return;
    }
    logger.info(`🔌 USB bridge active (adb: ${_adb.path}) — auto-maintaining reverse tcp:${port} every ${INTERVAL_MS / 1000}s`);
    tick(port);                                   // immediate first pass on startup
    _timer = setInterval(() => tick(port), INTERVAL_MS);
  });
};

const stopUsbBridge = () => {
  if (_timer) {
    clearInterval(_timer);
    _timer = null;
  }
};

module.exports = { startUsbBridge, stopUsbBridge };
