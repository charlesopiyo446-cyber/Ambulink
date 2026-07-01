#!/usr/bin/env node
/**
 * AMBULINK — print the live access endpoints (used by startsystem.bat /
 * refreshsystem.bat summaries). Shows every concurrent way the backend + apps
 * are reachable right now: localhost, LAN/WiFi IP, USB, and the internet tunnels.
 */
const os   = require('os');
const http = require('http');
const fs   = require('fs');
const path = require('path');

const PORT = process.env.PORT || '3000';

function lanIps() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const ni of ifs[name] || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push({ name, addr: ni.address });
    }
  }
  return out;
}

function ngrokUrl(timeout = 1500) {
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

function cloudflaredUrl() {
  // cloudflared quick-tunnel writes its public URL into this log; parse it out.
  try {
    const log = path.join(os.tmpdir(), 'ambulink-cloudflared.log');
    if (!fs.existsSync(log)) return null;
    const txt = fs.readFileSync(log, 'utf8');
    const m = txt.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com/i);
    return m ? m[0] : null;
  } catch { return null; }
}

(async () => {
  const ng = await ngrokUrl();
  const cf = cloudflaredUrl();
  const ips = lanIps();

  const G = '\x1b[32m', Y = '\x1b[33m', D = '\x1b[90m', B = '\x1b[1m', R = '\x1b[0m', C = '\x1b[36m';

  console.log(`${B}${C}  ACCESS ENDPOINTS  (all concurrent / always-on)${R}`);
  console.log(`${D}  --------------------------------------------------------------${R}`);
  console.log(`  ${B}Backend API${R}`);
  console.log(`    Local      ${G}http://localhost:${PORT}${R}   ${D}(web proxy + USB phone via adb reverse)${R}`);
  for (const ip of ips) console.log(`    WiFi/LAN   ${G}http://${ip.addr}:${PORT}${R}   ${D}(${ip.name})${R}`);
  console.log(`    Internet   ${ng ? G + ng + R : Y + 'ngrok tunnel not up yet' + R}   ${D}(mobile auto-learns via /public-url)${R}`);

  console.log(`\n  ${B}Web Dashboard${R}`);
  console.log(`    Local      ${G}https://localhost:5173${R}`);
  for (const ip of ips) console.log(`    WiFi/LAN   ${G}https://${ip.addr}:5173${R}`);
  console.log(`    Internet   ${cf ? G + cf + R : Y + 'cloudflared tunnel starting… (see its window)' + R}`);

  console.log(`\n  ${B}Mobile app — connected to backend on ALL paths at once:${R}`);
  console.log(`    ${G}•${R} USB        localhost:${PORT}  ${D}(adb reverse, auto-maintained by backend)${R}`);
  for (const ip of ips) { console.log(`    ${G}•${R} WiFi/LAN   ${ip.addr}:${PORT}`); break; }
  console.log(`    ${G}•${R} Internet   ${ng ? ng + ' (cellular / any network)' : 'ngrok (starting…)'}`);
  console.log(`${D}  --------------------------------------------------------------${R}`);
})();
