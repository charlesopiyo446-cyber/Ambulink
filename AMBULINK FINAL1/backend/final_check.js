/**
 * Final system check — confirms all actors work end-to-end through the Vite proxy
 */
const axios = require('axios');
const https = require('https');
// The Vite dev server now serves HTTPS (mkcert trusted cert — see web/vite.config.ts).
// Hitting it over http:// returns TLS bytes and fails to parse, so use https://.
// Node has its own CA bundle (doesn't read the OS store where the mkcert CA lives),
// so for this local check we accept the cert without OS-trust lookup.
const WEB = 'https://localhost:5173/api/v1';
const API = 'http://localhost:3000/api/v1';
axios.defaults.httpsAgent = new https.Agent({ rejectUnauthorized: false });

let ok = 0, fail = 0;
function log(label, success, detail='') {
  const icon = success ? '✅' : '❌';
  console.log(`  ${icon} ${label}${detail ? ' → '+detail : ''}`);
  success ? ok++ : fail++;
}

async function check(label, url, token) {
  try {
    const r = await axios.get(url, {headers:{Authorization:`Bearer ${token}`}, timeout:10000});
    log(label, r.data.success !== false, r.data.message || '');
    return r.data;
  } catch(e) { log(label, false, e.response?.data?.message || e.message); return null; }
}

async function main() {
  console.log('\n=== AMBULINK FINAL SYSTEM CHECK ===');

  // 1. Both servers respond
  try { const r = await axios.get(`${API}/health`); log('Backend API on :3000', r.data.success); }
  catch(e) { log('Backend API on :3000', false, e.message); }

  try { const r = await axios.get(`${WEB}/health`); log('Web Vite proxy on :5173', r.data.success); }
  catch(e) { log('Web Vite proxy on :5173', false, e.message); }

  // 2. All 6 actor logins through web proxy
  const actors = [
    { phone:'+256700000001', pw:'Password123!', role:'super_admin' },
    { phone:'+256771000001', pw:'Password123!', role:'hospital_admin' },
    { phone:'+256771000002', pw:'Password123!', role:'hospital_sysadmin' },
    { phone:'+256771000003', pw:'Password123!', role:'fleet_manager' },
    { phone:'+256771000010', pw:'Password123!', role:'driver' },
    { phone:'+256771000020', pw:'Password123!', role:'client' },
  ];

  const tokens = {};
  for (const a of actors) {
    try {
      const r = await axios.post(`${WEB}/auth/login`, {phone:a.phone,password:a.pw}, {timeout:10000});
      const t = r.data.data?.accessToken;
      const role = r.data.data?.user?.role;
      log(`Login as ${a.role} (through Vite proxy)`, !!t && role===a.role, `role=${role}`);
      if (t) tokens[a.role] = t;
    } catch(e) { log(`Login as ${a.role}`, false, e.response?.data?.message||e.message); }
  }

  // 3. Key endpoints per role through web proxy
  if (tokens.super_admin) {
    await check('SuperAdmin → /users/me', `${WEB}/users/me`, tokens.super_admin);
    await check('SuperAdmin → /tenants', `${WEB}/tenants`, tokens.super_admin);
    await check('SuperAdmin → /reports/audit-log', `${WEB}/reports/audit-log`, tokens.super_admin);
    await check('SuperAdmin → /ambulances/fleet-health', `${WEB}/ambulances/fleet-health`, tokens.super_admin);
  }
  if (tokens.hospital_admin) {
    await check('HospAdmin → /ambulances', `${WEB}/ambulances`, tokens.hospital_admin);
    await check('HospAdmin → /requests', `${WEB}/requests`, tokens.hospital_admin);
  }
  if (tokens.hospital_sysadmin) {
    await check('SysAdmin → /reports/audit-log', `${WEB}/reports/audit-log`, tokens.hospital_sysadmin);
    await check('SysAdmin → /reports/dashboard', `${WEB}/reports/dashboard`, tokens.hospital_sysadmin);
  }
  if (tokens.fleet_manager) {
    await check('Fleet → /ambulances', `${WEB}/ambulances`, tokens.fleet_manager);
    await check('Fleet → /incidents', `${WEB}/incidents`, tokens.fleet_manager);
  }
  if (tokens.driver) {
    await check('Driver → /users/me', `${WEB}/users/me`, tokens.driver);
    await check('Driver → /requests', `${WEB}/requests`, tokens.driver);
  }
  if (tokens.client) {
    await check('Client → /users/me', `${WEB}/users/me`, tokens.client);
    await check('Client → /tenants', `${WEB}/tenants`, tokens.client);
    await check('Client → /notifications', `${WEB}/notifications`, tokens.client);
  }

  console.log(`\n=== FINAL: ${ok} passed  ${fail} failed ===\n`);
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
