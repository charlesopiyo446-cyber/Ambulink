#!/usr/bin/env node
/**
 * AMBULINK - get login credentials (read-only).
 * Run by getcredentials.bat (node backend/scripts/get-credentials.js [roleFilter]).
 *
 * Lists every user account with its USER TYPE (role), login phone, tenant, and
 * PASSWORD, in a table. Passwords are stored as one-way bcrypt hashes, so they
 * cannot be "decrypted"; instead this verifies each user's hash (bcrypt.compare)
 * against the project's known default / seed / test passwords and prints the one
 * that matches. Accounts whose password was changed to something custom show
 * "(custom - unknown)" because a bcrypt hash is not reversible.
 *
 * SAFE: opens its own short-lived read-only DB connection and runs SELECT only.
 * It never writes, never kills anything, and never touches the running backend,
 * MySQL, Redis, or the tunnels - so it cannot interfere with a running system.
 *
 * Optional arg: a role (or substring) to filter, e.g.  getcredentials.bat driver
 */

process.noDeprecation = true; // keep the table output clean (mute dependency deprecation notices)

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

let mysql, bcrypt;
try {
  mysql = require('mysql2/promise');
  bcrypt = require('bcrypt');
} catch (e) {
  console.error('Missing dependencies - run:  cd backend && npm install');
  process.exit(2);
}

const C = {
  reset: '\x1b[0m', bold: '\x1b[1m', dim: '\x1b[90m',
  green: '\x1b[32m', red: '\x1b[31m', yellow: '\x1b[33m', cyan: '\x1b[36m',
};

// Known plaintext passwords used across the project (seed data, setTestPasswords,
// and the test suites). bcrypt.compare against each confirms the real password.
const ROLE_DEFAULT = {
  super_admin:       'SuperAdmin@2024',
  hospital_admin:    'Admin@2024',
  hospital_sysadmin: 'Sysadmin@2024',
  fleet_manager:     'Fleet@2024',
  driver:            'Driver@2024',
  client:            'Client@2024',
};
// Specific test phones -> password (from scripts/setTestPasswords.js).
const BY_PHONE = {
  '+256700000001': 'SuperAdmin@2024',
  '+256771000001': 'Admin@2024',
  '+256771000002': 'Sysadmin@2024',
  '+256771000003': 'Fleet@2024',
  '+256771000010': 'Driver@2024',
  '0712345678':    'Client@2024',
};
// All known candidates (most common first for speed).
const COMMON = [
  'Password123!', 'Ambulink@2024',
  'SuperAdmin@2024', 'Admin@2024', 'Sysadmin@2024', 'Fleet@2024', 'Driver@2024', 'Client@2024',
];

const dedup = (a) => [...new Set(a.filter(Boolean))];
const pad = (s, n) => {
  s = (s === null || s === undefined) ? '' : String(s);
  return s.length > n ? s.slice(0, n - 3) + '...' : s.padEnd(n);
};

async function main() {
  const roleFilter = (process.argv[2] || '').toLowerCase().trim();

  const conn = await mysql.createConnection({
    host:     process.env.DB_HOST || 'localhost',
    port:     parseInt(process.env.DB_PORT || '3306', 10),
    user:     process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    connectTimeout: 5000,
  });

  const [rows] = await conn.query(`
    SELECT u.id, u.role, u.full_name, u.phone, u.is_active, u.is_verified,
           t.name AS tenant, u.password_hash
    FROM users u
    LEFT JOIN tenants t ON u.tenant_id = t.id
    ORDER BY FIELD(u.role,'super_admin','hospital_sysadmin','hospital_admin','fleet_manager','driver','client'),
             t.name, u.id`);
  await conn.end();

  const users = roleFilter ? rows.filter((r) => String(r.role).toLowerCase().includes(roleFilter)) : rows;

  console.log(`\n${C.bold}${C.cyan}  AMBULINK - Login Credentials${C.reset}   ${C.dim}${new Date().toLocaleString()}${C.reset}`);
  console.log(`${C.yellow}  SENSITIVE: contains plaintext passwords - do not share. Read-only; no changes made.${C.reset}`);
  if (roleFilter) console.log(`${C.dim}  Filter: role contains "${roleFilter}"${C.reset}`);
  console.log(`${C.dim}  Resolving ${users.length} account(s) against known passwords...${C.reset}\n`);

  // Resolve each user's password by verifying the hash against the candidates.
  let matched = 0;
  const byRole = {};
  for (const u of users) {
    const candidates = dedup([BY_PHONE[u.phone], ROLE_DEFAULT[u.role], ...COMMON]);
    let pw = null;
    for (const c of candidates) {
      try { if (await bcrypt.compare(c, u.password_hash || '')) { pw = c; break; } } catch { /* bad hash */ }
    }
    if (pw) matched++;
    u._pw = pw;
    (byRole[u.role] = byRole[u.role] || []).push(u);
  }

  // Table
  const COLS = [
    ['ID', 5], ['USER TYPE (role)', 18], ['NAME', 22], ['PHONE (login)', 16],
    ['TENANT', 24], ['PASSWORD', 18], ['ACT', 4], ['VER', 4],
  ];
  const header = COLS.map(([h, w]) => pad(h, w)).join(' | ');
  const rule = COLS.map(([, w]) => '-'.repeat(w)).join('-+-');

  console.log(`  ${C.bold}${header}${C.reset}`);
  console.log(`  ${C.dim}${rule}${C.reset}`);

  const roleOrder = ['super_admin', 'hospital_sysadmin', 'hospital_admin', 'fleet_manager', 'driver', 'client'];
  const roles = [...new Set([...roleOrder.filter((r) => byRole[r]), ...Object.keys(byRole)])];

  for (const role of roles) {
    for (const u of byRole[role]) {
      const pwCell = u._pw ? `${C.green}${pad(u._pw, 18)}${C.reset}` : `${C.dim}${pad('(custom - unknown)', 18)}${C.reset}`;
      const act = u.is_active ? `${C.green}Y${C.reset}  ` : `${C.red}N${C.reset}  `;
      const ver = u.is_verified ? 'Y  ' : `${C.yellow}N${C.reset}  `;
      console.log(
        `  ${pad(u.id, 5)} | ${pad(u.role, 18)} | ${pad(u.full_name, 22)} | ${pad(u.phone, 16)} | ${pad(u.tenant || '(none)', 24)} | ${pwCell} | ${act}| ${ver}`,
      );
    }
  }

  // Summary
  console.log(`\n${C.dim}  ----------------------------------------------------------------${C.reset}`);
  const counts = roles.map((r) => `${r}:${byRole[r].length}`).join('  ');
  console.log(`  ${C.bold}Totals${C.reset}  ${users.length} account(s)   ${C.dim}${counts}${C.reset}`);
  console.log(`  ${C.green}${matched}${C.reset} resolved to a known password, ${C.dim}${users.length - matched} custom/unknown (hash not reversible)${C.reset}`);
  console.log('');
}

main().catch((e) => {
  if (/ECONNREFUSED|ETIMEDOUT|getaddrinfo|ENOTFOUND/.test(e.message)) {
    console.error(`\n  Cannot reach the database (${e.message}). Is MySQL running? Try startsystem.bat.\n`);
  } else {
    console.error('get-credentials error:', e.message);
  }
  process.exit(1);
});
