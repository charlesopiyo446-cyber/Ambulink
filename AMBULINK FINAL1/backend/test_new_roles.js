/**
 * Verifies the newly first-class roles: dispatcher & report_analyst.
 *  - hospital_admin can create both
 *  - both can log in
 *  - dispatcher can create an emergency request (201)
 *  - report_analyst can read reports + audit-log (200) but NOT create a request (403)
 */
const axios = require('axios');
const API = process.env.API || `http://localhost:${process.env.TEST_PORT || 3000}/api/v1`;
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${extra ? '  — ' + extra : ''}`); cond ? pass++ : fail++; };

const login = async (phone) => {
  const r = await axios.post(`${API}/auth/login`, { phone, password: 'Password123!' }, { validateStatus: () => true });
  return r.data?.data?.accessToken || r.data?.data?.token || r.data?.accessToken;
};
const H = (t) => ({ headers: { Authorization: `Bearer ${t}` }, validateStatus: () => true });

(async () => {
  const HA = await login('+256771000001');
  ok('hospital_admin login', !!HA);
  if (!HA) return done();

  const stamp = Date.now().toString().slice(-7);
  const dispPhone = `+25670${stamp}`;
  const raPhone   = `+25671${stamp}`;

  // create dispatcher
  let r = await axios.post(`${API}/users/staff`, { fullName: 'Test Dispatcher', phone: dispPhone, password: 'Password123!', role: 'dispatcher' }, H(HA));
  ok('HA creates dispatcher (201)', r.status === 201, `got ${r.status} ${JSON.stringify(r.data?.error||r.data?.message||'')}`);

  // create report_analyst
  r = await axios.post(`${API}/users/staff`, { fullName: 'Test Analyst', phone: raPhone, password: 'Password123!', role: 'report_analyst' }, H(HA));
  ok('HA creates report_analyst (201)', r.status === 201, `got ${r.status}`);

  const dispT = await login(dispPhone);
  const raT   = await login(raPhone);
  ok('dispatcher login', !!dispT);
  ok('report_analyst login', !!raT);

  // dispatcher write-access proof via a SCHEDULED non-emergency booking (far-future
  // pickup → no immediate dispatch, so the live dispatch engine is NOT triggered).
  let bookingId = null;
  if (dispT) {
    const pickupAt = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString().slice(0, 19).replace('T', ' ');
    r = await axios.post(`${API}/requests/non-emergency`, { scene_lat: 2.7724, scene_lng: 32.2881, pickup_at: pickupAt, payment_method: 'cash', notes: 'role-verification (auto)' }, H(dispT));
    ok('dispatcher POST /requests/non-emergency (201)', r.status === 201, `got ${r.status} ${JSON.stringify(r.data?.error||'')}`);
    bookingId = r.data?.data?.requestId || r.data?.data?.id;
    r = await axios.get(`${API}/requests`, H(dispT));
    ok('dispatcher GET /requests (200, own list)', r.status === 200, `got ${r.status}`);
    // clean up the scheduled booking so nothing lingers in the live system
    if (bookingId) { await axios.patch(`${API}/requests/${bookingId}/cancel`, { reason: 'verification cleanup' }, H(dispT)).catch(() => {}); }
  }

  // report_analyst: read access (200) + correctly blocked from creating (403, rejected
  // by RBAC before any dispatch logic runs — fully non-disruptive).
  if (raT) {
    r = await axios.get(`${API}/reports/dashboard`, H(raT));
    ok('report_analyst GET /reports/dashboard (200)', r.status === 200, `got ${r.status}`);
    r = await axios.get(`${API}/reports/audit-log`, H(raT));
    ok('report_analyst GET /reports/audit-log (200)', r.status === 200, `got ${r.status}`);
    r = await axios.post(`${API}/requests/emergency`, { scene_lat: 2.77, scene_lng: 32.28, emergency_type: 'accident' }, H(raT));
    ok('report_analyst CANNOT create request (403)', r.status === 403, `got ${r.status}`);
  }

  // self-clean the temporary verification accounts
  if (dispT) { await axios.delete(`${API}/users/me`, H(dispT)).catch(() => {}); }
  if (raT)   { await axios.delete(`${API}/users/me`, H(raT)).catch(() => {}); }

  done();
})().catch(e => { console.error('FATAL', e.message); process.exit(1); });

function done() { console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0); }
