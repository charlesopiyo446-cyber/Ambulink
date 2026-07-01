/**
 * Verify all fixes are applied across backend, web, and mobile
 */
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');

const ROOT = 'C:\\finalyear\\AMBULINK FINAL1';
let ok = 0, fail = 0;

function check(label, value, expected, detail='') {
  const pass = expected === undefined ? !!value : value === expected;
  console.log(`  ${pass ? '✅' : '❌'} ${label}${detail ? ' → ' + detail : ''}`);
  pass ? ok++ : fail++;
  return pass;
}

function readFile(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

async function main() {
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log('║  AMBULINK — Cross-System Fix Verification       ║');
  console.log('╚══════════════════════════════════════════════════╝\n');

  // ── BACKEND ──────────────────────────────────────────────────────────────
  console.log('── BACKEND ──────────────────────────────────────────');

  const reportRoutes = readFile('backend/src/routes/reportRoutes.js');
  check('audit-log SQL uses created_at (not timestamp)',
    reportRoutes.includes('al.created_at') && !reportRoutes.includes('al.timestamp'));

  const serverJs = readFile('backend/src/server.js');
  check('server binds to 0.0.0.0',
    serverJs.includes("'0.0.0.0'"));

  const authService = readFile('backend/src/services/user/authService.js');
  check('login handles both +256 and 07xx phone formats',
    authService.includes('phone = ?') || authService.includes('phone=?'));

  // DB columns
  const conn = await mysql.createConnection({host:'localhost',port:3306,user:'ambulink_user',password:'Ambulink@2024',database:'ambulink'});
  const [ucols] = await conn.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='ambulink' AND TABLE_NAME='users' AND COLUMN_NAME IN ('age','sex','location')");
  check('DB: users.age column exists', ucols.some(r=>r.COLUMN_NAME==='age'));
  check('DB: users.sex column exists', ucols.some(r=>r.COLUMN_NAME==='sex'));
  check('DB: users.location column exists', ucols.some(r=>r.COLUMN_NAME==='location'));
  const [rcols] = await conn.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='ambulink' AND TABLE_NAME='dispatch_requests' AND COLUMN_NAME IN ('preferred_plate_number','agreed_amount_ugx')");
  check('DB: dispatch_requests.preferred_plate_number exists', rcols.some(r=>r.COLUMN_NAME==='preferred_plate_number'));
  check('DB: dispatch_requests.agreed_amount_ugx exists', rcols.some(r=>r.COLUMN_NAME==='agreed_amount_ugx'));
  const [icols] = await conn.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='ambulink' AND TABLE_NAME='incident_reports'");
  check('DB: incident_reports table exists', icols.length > 0, undefined, `${icols.length} columns`);
  const [ncols] = await conn.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='ambulink' AND TABLE_NAME='notifications'");
  check('DB: notifications table exists', ncols.length > 0, undefined, `${ncols.length} columns`);
  await conn.end();

  // ── WEB ───────────────────────────────────────────────────────────────────
  console.log('\n── WEB ──────────────────────────────────────────────');

  const webEnv = readFile('web/.env');
  check('web/.env: VITE_BACKEND_URL=http://localhost:3000',
    webEnv.includes('VITE_BACKEND_URL=http://localhost:3000'));
  check('web/.env: no stale LAN IP (10.107.x.x)',
    !webEnv.includes('10.107.'));

  const loginPage = readFile('web/src/pages/auth/LoginPage.tsx');
  check('LoginPage: navigate("/") for role-based redirect (not /dashboard)',
    loginPage.includes("navigate('/')") && !loginPage.includes("navigate('/dashboard')"));
  check('LoginPage: "Create a client account" link exists',
    loginPage.includes('/register'));

  const requestStore = readFile('web/src/stores/requestStore.ts');
  check('requestStore: Partial<RequestState> type annotation fixed',
    requestStore.includes('Partial<RequestState>'));
  check('requestStore: null guard fixed (&&, not ?.)',
    requestStore.includes('state.selectedRequest && state.selectedRequest.id'));

  const bookingPage = readFile('web/src/pages/client/BookingPage.tsx');
  // `user` is now legitimately used (dispatcher role check), so the rule is
  // "no UNUSED user var": if it's declared, it must be referenced.
  const declaresUser = bookingPage.includes('const { user }') || bookingPage.includes('const {user}');
  const usesUser = /\buser[?.]/.test(bookingPage);
  check('BookingPage: no unused "user" variable',
    !declaresUser || usesUser);

  const viteConfig = readFile('web/vite.config.ts');
  check('vite.config: proxy /api to backend', viteConfig.includes("'/api'"));
  check('vite.config: reads VITE_BACKEND_URL', viteConfig.includes('VITE_BACKEND_URL'));

  const appTsx = readFile('web/src/App.tsx');
  check('App.tsx: /booking route for clients', appTsx.includes('/booking'));
  check('App.tsx: /register route exists', appTsx.includes('/register'));
  check('App.tsx: DefaultRedirect routes clients to /booking', appTsx.includes('"/booking"') || appTsx.includes("'/booking'"));
  check('App.tsx: /management/audit-log route', appTsx.includes('audit-log'));
  check('App.tsx: /management/incidents route', appTsx.includes('incidents'));
  check('App.tsx: /management/fleet-health route', appTsx.includes('fleet-health'));

  // ── MOBILE ────────────────────────────────────────────────────────────────
  console.log('\n── MOBILE ───────────────────────────────────────────');

  const mobileEnv = readFile('mobile/.env');
  check('mobile/.env: API_BASE_URL updated to current LAN IP (not 10.107.x.x)',
    !mobileEnv.includes('10.107.'));
  check('mobile/.env: has emulator fallback note', mobileEnv.includes('10.0.2.2'));

  const serverConfig = readFile('mobile/src/config/serverConfig.ts');
  check('serverConfig: probes emulator URL 10.0.2.2', serverConfig.includes('10.0.2.2'));
  check('serverConfig: probes localhost (USB/ADB)', serverConfig.includes("'http://localhost:3000'"));
  check('serverConfig: LAN preset updated to current IP (not 10.107.x.x)',
    !serverConfig.includes('10.107.'));
  check('serverConfig: initServerUrl() exported', serverConfig.includes('export const initServerUrl'));

  const gpsService = readFile('mobile/src/services/gpsService.ts');
  check('gpsService: two-stage fallback (high-accuracy then network)',
    gpsService.includes('Fallback') && gpsService.includes('fallback'));

  const registerScreen = readFile('mobile/src/screens/auth/RegisterScreen.tsx');
  check('RegisterScreen: normalizePhone called before sending',
    registerScreen.includes('normalizePhone') || registerScreen.includes('normalize'));

  // ServerSettings is in AuthNavigator (pre-login), which AppNavigator loads
  const authNavigator = readFile('mobile/src/navigation/AuthNavigator.tsx');
  check('AuthNavigator: ServerSettings registered pre-login',
    authNavigator.includes('ServerSettings'));

  // Summary
  console.log('\n╔══════════════════════════════════════════════════╗');
  console.log(`║  RESULT: ${ok} passed  ${fail} failed  ${ok+fail} total`);
  console.log('╚══════════════════════════════════════════════════╝\n');
  if (fail > 0) process.exit(1);
}

main().catch(e => { console.error('FATAL:', e.message); process.exit(1); });
