// Concurrent SOS burst: N distinct clients fire SOS simultaneously. Verify:
//  (1) no crash/hang, (2) no ambulance assigned to two of THESE requests at once.
const axios = require('axios');
const db = require('./src/config/database');
const BASE = 'http://localhost:3000/api/v1';
const PW = 'Ambulink@2026';
const PHONES = ['+256770090001','+256770090002','+256770090003','+256770090004','+256770090005','+256770090006'];
const login = async (phone) => (await axios.post(`${BASE}/auth/login`,{phone,password:PW})).data.data.accessToken;

(async () => {
  let pass=0, fail=0; const ok=(c,m)=>{c?pass++:fail++;console.log(`  ${c?'PASS':'FAIL'}  ${m}`);};
  try {
    // Resolve client ids + clean any open emergencies so the active-emergency guard
    // doesn't dedup this run.
    const ph = PHONES.map(p=>`'${p}'`).join(',');
    const clients = await db.query(`SELECT id, phone FROM users WHERE phone IN (${ph})`);
    const ids = clients.map(c=>c.id);
    await db.query(`UPDATE dispatch_requests SET status='cancelled' WHERE client_id IN (${ids.map(()=>'?').join(',')}) AND status NOT IN ('completed','cancelled','cancelled_admin','failed')`, ids);

    const tokens = await Promise.all(PHONES.map(login));
    ok(tokens.every(Boolean), `logged in ${tokens.length} clients`);

    const scenes=[{lat:0.3389,lng:32.5765},{lat:0.35,lng:32.58},{lat:-0.6075,lng:30.648},{lat:0.4395,lng:33.203},{lat:0.33,lng:32.57},{lat:-0.6,lng:30.65}];
    const t0=Date.now();
    const res = await Promise.allSettled(tokens.map((tok,i)=>
      axios.post(`${BASE}/requests/emergency`,{scene_lat:scenes[i].lat,scene_lng:scenes[i].lng,scene_accuracy_m:10,emergency_type:'general',ambulances_needed:1},{headers:{Authorization:`Bearer ${tok}`}})));
    const elapsed=Date.now()-t0;
    const fulfilled=res.filter(r=>r.status==='fulfilled' && r.value.status===201);
    ok(fulfilled.length===tokens.length, `all ${tokens.length} SOS returned 201 (no crash/hang) in ${elapsed}ms`);
    const reqIds=[...new Set(fulfilled.map(r=>r.value.data.data.requestId).filter(Boolean))];
    ok(reqIds.length===tokens.length, `created ${reqIds.length} distinct requests  — ${reqIds.join(',')}`);

    await new Promise(r=>setTimeout(r,5000)); // let fire-and-forget dispatch settle

    if (reqIds.length) {
      const place=reqIds.map(()=>'?').join(',');
      // Among THESE requests, is any single ambulance assigned to more than one?
      const dups = await db.query(
        `SELECT ambulance_id, COUNT(DISTINCT request_id) c FROM dispatch_assignments
         WHERE request_id IN (${place}) AND status IN ('notified','pending_approval','accepted')
         GROUP BY ambulance_id HAVING c>1`, reqIds);
      ok(dups.length===0, `no ambulance double-assigned across the burst  — collisions=${dups.length}`);

      const rows = await db.query(
        `SELECT request_id, ambulance_id, status FROM dispatch_assignments
         WHERE request_id IN (${place}) AND status IN ('notified','pending_approval','accepted')`, reqIds);
      const units=rows.map(r=>r.ambulance_id);
      ok(new Set(units).size===units.length, `every open assignment uses a distinct unit  — ${rows.length} assignments, ${new Set(units).size} unique`);
      const served=new Set(rows.map(r=>r.request_id));
      console.log(`  INFO  ${served.size}/${reqIds.length} requests got a unit (rest = pending_no_units, expected when fleet exhausted)`);
    }
    console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  } catch(e){ console.error('ERR', e.response?.data||e.message); }
  process.exit(0);
})();
