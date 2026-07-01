/**
 * Registration regression test — client self-registration with/without OTP.
 *
 * Usage: node test_registration.js <port> <mode>
 *   mode = 'nootp'  → REQUIRE_CLIENT_OTP off: auto-verified, immediate login
 *   mode = 'otp'    → REQUIRE_CLIENT_OTP on:  must verify before login
 */
const http = require('http');
const db = require('./src/config/database');

const PORT = parseInt(process.argv[2] || '3000', 10);
const MODE = process.argv[3] || 'nootp';

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', reject);
    if (postData) r.write(postData);
    r.end();
  });
}

let pass = 0, fail = 0;
const check = (label, cond, extra) => { console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}${extra ? '  ('+extra+')' : ''}`); cond ? pass++ : fail++; };

async function run() {
  console.log(`=== Registration test  (port ${PORT}, mode=${MODE}) ===\n`);
  const stamp = Date.now().toString().slice(-9);
  const phone = '+25677' + stamp;            // unique
  const pwd = 'Passw0rd!';
  const base = { fullName: 'Test Client', phone, password: pwd, privacyConsent: 'true' };

  const phonesToClean = [phone];
  try {
    // 1. Register
    const reg = await req('POST', '/auth/register', base);
    check('register returns 201', reg.status === 201, 'got ' + reg.status);
    const data = reg.body?.data || {};
    const userId = data.userId;

    if (MODE === 'nootp') {
      check('otpRequired === false', data.otpRequired === false);
      check('verified === true', data.verified === true);
      // 2. Immediate login works (no verification step)
      const login = await req('POST', '/auth/login', { phone, password: pwd });
      check('immediate login succeeds (200)', login.status === 200, 'got ' + login.status);
      check('login returns accessToken', !!login.body?.data?.accessToken);
    } else {
      check('otpRequired === true', data.otpRequired === true);
      // 2. Login BEFORE verifying must be blocked
      const blocked = await req('POST', '/auth/login', { phone, password: pwd });
      check('login blocked before verify (401)', blocked.status === 401, 'got ' + blocked.status);
      // 3. Verify with the dev OTP, then login works
      const otp = data._devOtp;
      check('dev OTP present in non-prod', !!otp);
      const verify = await req('POST', '/auth/verify-otp', { userId, otp });
      check('verify-otp succeeds (200)', verify.status === 200, 'got ' + verify.status);
      const login2 = await req('POST', '/auth/login', { phone, password: pwd });
      check('login after verify succeeds (200)', login2.status === 200, 'got ' + login2.status);
    }

    // 4. Duplicate phone rejected
    const dup = await req('POST', '/auth/register', base);
    check('duplicate phone rejected (409)', dup.status === 409, 'got ' + dup.status);

    // 5. Privilege-escalation attempt must NOT create a privileged account
    const escPhone = '+25678' + stamp;
    phonesToClean.push(escPhone);
    const esc = await req('POST', '/auth/register', { ...base, phone: escPhone, role: 'super_admin' });
    check('role=super_admin rejected by validator (400)', esc.status === 400, 'got ' + esc.status);
    const escRow = await db.query('SELECT role FROM users WHERE phone = ?', [escPhone]);
    check('no super_admin account created', escRow.length === 0 || escRow[0].role === 'client');

    // 6. Weak password rejected
    const weak = await req('POST', '/auth/register', { ...base, phone: '+25679' + stamp, password: 'weak' });
    check('weak password rejected (400)', weak.status === 400, 'got ' + weak.status);

    // 7. Missing privacy consent rejected
    const noConsent = await req('POST', '/auth/register', { fullName: 'X', phone: '+25671' + stamp, password: pwd });
    check('missing privacyConsent rejected (400)', noConsent.status === 400, 'got ' + noConsent.status);

  } finally {
    for (const p of phonesToClean) {
      const rows = await db.query('SELECT id FROM users WHERE phone = ?', [p]).catch(() => []);
      for (const u of rows) {
        await db.query('DELETE FROM refresh_tokens WHERE user_id = ?', [u.id]).catch(() => {});
        await db.query('DELETE FROM audit_log WHERE entity_id = ? AND entity_type = "user"', [u.id]).catch(() => {});
        await db.query('DELETE FROM users WHERE id = ?', [u.id]).catch(() => {});
      }
      await db.query('DELETE FROM otp_codes WHERE phone = ?', [p]).catch(() => {});
    }
  }

  console.log(`\n=== ${pass} passed  ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
run().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
