/**
 * Idempotency regression test — offline-queue replay must not double-dispatch.
 *
 * Simulates the client offline queue re-POSTing the SAME emergency (same queueId)
 * because the first response was lost. The backend must return the SAME requestId
 * both times and create only ONE dispatch_request.
 *
 * Run: node test_idempotency.js   (backend must be running on :3000)
 */
const http = require('http');
const db = require('./src/config/database');

function req(method, path, body, token) {
  return new Promise((resolve, reject) => {
    const postData = body ? JSON.stringify(body) : null;
    const r = http.request({
      hostname: 'localhost', port: 3000, path: '/api/v1' + path, method,
      headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) },
    }, res => { let d = ''; res.on('data', c => d += c); res.on('end', () => { try { resolve({ status: res.statusCode, body: JSON.parse(d) }); } catch { resolve({ status: res.statusCode, body: d }); } }); });
    r.on('error', reject);
    if (postData) r.write(postData);
    r.end();
  });
}
const login = async (phone) => (await req('POST', '/auth/login', { phone, password: 'Password123!' })).body?.data?.accessToken;

let pass = 0, fail = 0;
const check = (label, cond) => { console.log(`  ${cond ? 'PASS' : 'FAIL'}  ${label}`); cond ? pass++ : fail++; };

async function run() {
  console.log('=== Emergency idempotency (offline-replay) test ===\n');
  const CL = await login('+256771000020');
  if (!CL) { console.log('Could not log in client'); process.exit(1); }

  const key = `test_idem_${Date.now()}`;
  const payload = { scene_lat: 0.3476, scene_lng: 32.5825, emergency_type: 'general', idempotencyKey: key };

  let id1, id2;
  try {
    const r1 = await req('POST', '/requests/emergency', payload, CL);
    const r2 = await req('POST', '/requests/emergency', payload, CL); // replay, same key
    id1 = r1.body?.data?.requestId;
    id2 = r2.body?.data?.requestId;
    console.log(`  first -> ${r1.status} id=${id1}, replay -> ${r2.status} id=${id2}`);

    check('both calls return 201/200', [200, 201].includes(r1.status) && [200, 201].includes(r2.status));
    check('replay returns the SAME requestId', id1 && id2 && id1 === id2);

    const rows = await db.query(
      `SELECT COUNT(*) c FROM dispatch_requests WHERE client_id = 8 AND scene_lat = 0.3476 AND id = ?`, [id1]
    );
    check('exactly one dispatch_request row exists for that id', rows[0].c === 1);

    // A DIFFERENT key must create a NEW request (no false dedup)
    const r3 = await req('POST', '/requests/emergency', { ...payload, idempotencyKey: key + '_other' }, CL);
    const id3 = r3.body?.data?.requestId;
    check('different key creates a different request', id3 && id3 !== id1);

    // cleanup the extra one
    if (id3) { await db.query('DELETE FROM dispatch_assignments WHERE request_id=?', [id3]).catch(()=>{}); await db.query('DELETE FROM dispatch_requests WHERE id=?', [id3]).catch(()=>{}); }
  } finally {
    if (id1) {
      await db.query('DELETE FROM dispatch_assignments WHERE request_id=?', [id1]).catch(() => {});
      await db.query('DELETE FROM dispatch_requests WHERE id=?', [id1]).catch(() => {});
    }
  }

  console.log(`\n=== ${pass} passed  ${fail} failed ===`);
  process.exit(fail ? 1 : 0);
}
run().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
