#!/usr/bin/env node
/**
 * AMBULINK - free conflicting processes before the system starts.
 * Run by startsystem.bat / refreshsystem.bat (node backend/scripts/free-ports.js).
 *
 * What it does (Windows only):
 *   - FORCE-frees the service ports AMBULINK must bind itself: 3000 (backend),
 *     5173 (web), 8081 (Metro). Any process listening there - a stale AMBULINK
 *     run OR an unrelated app - is killed so our services can start to completion.
 *   - For infra ports we ATTACH to (3306 MySQL, 6379 Redis): the listener is KEPT
 *     if it is the expected program (mysqld.exe / redis-server.exe) so we reuse it;
 *     a DIFFERENT program squatting the port is killed so XAMPP/Redis can bind.
 *   - Clears a STALE ngrok agent ONLY if ngrok.exe is running but its inspector
 *     (127.0.0.1:4040) is dead (a zombie that would block a fresh tunnel). A
 *     HEALTHY ngrok/cloudflared tunnel is never touched - connectivity preserved.
 *   - Never kills PID 0 or this script's own process.
 *
 * Always exits 0 (best-effort cleanup must never block startup).
 */

const { execSync } = require('child_process');
const net = require('net');

const C = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[90m',
  green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m',
};

if (process.platform !== 'win32') {
  console.log('free-ports: non-Windows platform - skipping.');
  process.exit(0);
}

// Ports AMBULINK binds itself -> any listener is a conflict to remove.
const FORCE_PORTS = [
  { port: 3000, label: 'Backend API' },
  { port: 5173, label: 'Web dashboard' },
  { port: 8081, label: 'Metro bundler' },
];

// Infra we attach to -> keep the expected exe, kill a foreign squatter.
const ATTACH_PORTS = [
  { port: 3306, label: 'MySQL (XAMPP)', keepExe: 'mysqld.exe' },
  { port: 6379, label: 'Redis',         keepExe: 'redis-server.exe' },
];

function run(cmd) {
  try { return execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch (e) { return (e && e.stdout) ? e.stdout.toString() : ''; }
}

// port -> Set(pid) for LISTENING sockets, from a single netstat pass.
function listeningPidsByPort() {
  const map = new Map();
  const out = run('netstat -ano -p TCP');
  for (const line of out.split('\n')) {
    const p = line.trim().split(/\s+/);
    // Proto  Local  Foreign  State  PID
    if (p.length >= 5 && p[3] === 'LISTENING') {
      const m = p[1].match(/:(\d+)$/);
      if (m) {
        const port = parseInt(m[1], 10);
        const pid = parseInt(p[4], 10);
        if (!map.has(port)) map.set(port, new Set());
        map.get(port).add(pid);
      }
    }
  }
  return map;
}

// pid -> image name, from a single tasklist pass.
function imageByPid() {
  const map = new Map();
  const out = run('tasklist /FO CSV /NH');
  for (const line of out.split('\n')) {
    const m = line.match(/^"([^"]+)","(\d+)"/);
    if (m) map.set(parseInt(m[2], 10), m[1]);
  }
  return map;
}

function kill(pid) {
  try { execSync(`taskkill /F /PID ${pid} /T`, { stdio: 'ignore' }); return true; }
  catch { return false; }
}

function portOpen(port, timeout = 800) {
  return new Promise((resolve) => {
    const s = new net.Socket();
    s.setTimeout(timeout);
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error',   () => resolve(false));
    s.once('timeout', () => { s.destroy(); resolve(false); });
    s.connect(port, '127.0.0.1');
  });
}

(async () => {
  console.log(`${C.bold}${C.cyan}  Clearing conflicting processes ...${C.reset}`);

  const portPids = listeningPidsByPort();
  const images   = imageByPid();
  const self     = process.pid;
  let killedAny  = false;

  // 1. Force-free our own service ports.
  for (const { port, label } of FORCE_PORTS) {
    const pids = portPids.get(port);
    if (!pids || pids.size === 0) { console.log(`    ${C.dim}port ${port} (${label}) - clear${C.reset}`); continue; }
    for (const pid of pids) {
      if (!pid || pid === 0 || pid === self) continue;
      const img = images.get(pid) || 'unknown';
      const ok = kill(pid);
      killedAny = killedAny || ok;
      console.log(`    ${ok ? C.yellow + 'killed' : C.red + 'FAILED'}${C.reset} ${img} (PID ${pid}) on port ${port} ${C.dim}- ${label}${C.reset}`);
    }
  }

  // 2. Infra ports - keep the expected exe, kill a foreign squatter.
  for (const { port, label, keepExe } of ATTACH_PORTS) {
    const pids = portPids.get(port);
    if (!pids || pids.size === 0) { console.log(`    ${C.dim}port ${port} (${label}) - free, will be started${C.reset}`); continue; }
    for (const pid of pids) {
      if (!pid || pid === 0 || pid === self) continue;
      const img = images.get(pid) || 'unknown';
      if (img.toLowerCase() === keepExe.toLowerCase()) {
        console.log(`    ${C.green}keep${C.reset}   ${img} (PID ${pid}) on port ${port} ${C.dim}- ${label}, will attach${C.reset}`);
      } else {
        const ok = kill(pid);
        killedAny = killedAny || ok;
        console.log(`    ${ok ? C.yellow + 'killed' : C.red + 'FAILED'}${C.reset} ${img} (PID ${pid}) squatting port ${port} ${C.dim}- frees ${label}${C.reset}`);
      }
    }
  }

  // 3. Stale ngrok zombie: process alive but inspector dead -> remove so a fresh
  //    tunnel can claim the static domain. A healthy tunnel (4040 up) is kept.
  const ngrokRunning = [...images.values()].some((n) => n.toLowerCase() === 'ngrok.exe');
  if (ngrokRunning) {
    const agentUp = await portOpen(4040);
    if (!agentUp) {
      try { execSync('taskkill /F /IM ngrok.exe /T', { stdio: 'ignore' }); killedAny = true;
        console.log(`    ${C.yellow}killed${C.reset} stale ngrok.exe ${C.dim}- inspector 4040 was dead (zombie)${C.reset}`);
      } catch {}
    } else {
      console.log(`    ${C.green}keep${C.reset}   ngrok.exe ${C.dim}- tunnel healthy on 4040, connectivity preserved${C.reset}`);
    }
  }

  if (!killedAny) console.log(`    ${C.green}No conflicting processes found.${C.reset}`);
  console.log(`${C.dim}  ----------------------------------------------------------${C.reset}`);
  process.exit(0);
})();
