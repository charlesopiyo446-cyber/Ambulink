/**
 * Change Set C — Optional location for non-emergency bookings.
 * Non-emergency requests may omit scene_lat/lng; emergency requests still require them.
 */
const http = require('http');
const PORT = parseInt(process.argv[2] || '3000', 10);
let pass = 0, fail = 0;
const ok = (n, c, extra) => { console.log(`  ${c ? 'PASS' : 'FAIL'}  ${n}${extra ? '  — ' + extra : ''}`); c ? pass++ : fail++; };

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: 'localhost', port: PORT, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', reject); if (data) r.write(data); r.end();
  });
}
const login = async (phone, pw = 'Password123!') => (await req('POST', '/auth/login', { phone, password: pw })).body.data?.accessToken;

(async () => {
  console.log('=== Change Set C: optional non-emergency location ===\n');
  const CL = await login('+256771000020');
  ok('client login', !!CL);
  if (!CL) return done();

  // C-test-1: non-emergency with NO scene coords but a destination address → 201
  const noLoc = await req('POST', '/requests/non-emergency', {
    destination_address: 'Lacor Hospital, Gulu', notes: 'Patient at home, call on arrival', payment_method: 'cash',
  }, CL);
  ok('non-emergency without location (201)', noLoc.status === 201, 'got ' + noLoc.status + ' ' + JSON.stringify(noLoc.body?.error || ''));

  // C-test-2: fully empty body → 400 (soft guard)
  const empty = await req('POST', '/requests/non-emergency', { payment_method: 'cash' }, CL);
  ok('empty booking rejected (400)', empty.status === 400, 'got ' + empty.status);

  // C-test-3: EMERGENCY still requires location → 400
  const emNoLoc = await req('POST', '/requests/emergency', { emergency_type: 'general' }, CL);
  ok('emergency without location rejected (400)', emNoLoc.status === 400, 'got ' + emNoLoc.status);

  // C-test-4: non-emergency with destination only (no scene) → 201, fare uses default
  const destOnly = await req('POST', '/requests/non-emergency', {
    destination_lat: 0.36, destination_lng: 32.60, destination_address: 'Gulu RRH', payment_method: 'cash',
  }, CL);
  ok('non-emergency destination-only (201)', destOnly.status === 201, 'got ' + destOnly.status);

  // C-test (extra): with scene location still works
  const withLoc = await req('POST', '/requests/non-emergency', {
    scene_lat: 0.347, scene_lng: 32.582, destination_address: 'Hospital', payment_method: 'cash',
  }, CL);
  ok('non-emergency with location (201)', withLoc.status === 201, 'got ' + withLoc.status);

  done();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

function done() { console.log(`\n=== ${pass} passed  ${fail} failed ===`); process.exit(fail ? 1 : 0); }
