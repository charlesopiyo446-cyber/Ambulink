// Driver self-deploy / confirm / undeploy cycle across all demo tenants.
// Each driver is paired with a DISTINCT ambulance (driver i ↔ ambulance i) so deploys
// never collide. The min-ambulance floor (§4, separately covered by
// _test_availability_rule.js) is temporarily set to 0 for the demo tenants during the
// run so a driver can undeploy their own (only on-duty) unit; the original floor is
// restored in `finally`, and the units are left available.
const http = require('http');
const data = require('./_seed_final_credentials.json');
const db = require('./src/config/database');
const PASSWORD = data.password;
const req = (method, path, body, token) => new Promise((resolve) => {
  const d = body ? JSON.stringify(body) : null;
  const r = http.request({ host:'localhost', port:3000, path:'/api/v1'+path, method,
    headers:{ 'Content-Type':'application/json', ...(token?{Authorization:'Bearer '+token}:{}), ...(d?{'Content-Length':Buffer.byteLength(d)}:{}) }},
    res => { let b=''; res.on('data',c=>b+=c); res.on('end',()=>{ let j; try{j=JSON.parse(b);}catch{j=b;} resolve({status:res.statusCode, body:j}); }); });
  r.on('error',e=>resolve({status:0,body:e.message})); if(d) r.write(d); r.end();
});
const login = async (phone) => (await req('POST','/auth/login',{phone,password:PASSWORD})).body?.data?.accessToken;

(async () => {
  let pass=0, fail=0;
  const savedFloors = {};
  try {
    // Isolate from the min-ambulance floor so undeploy of the single on-duty unit is allowed.
    for (const t of data.tenants) {
      const [row] = await db.query('SELECT min_available_ambulances FROM tenants WHERE id=?', [t.id]);
      savedFloors[t.id] = row ? row.min_available_ambulances : 1;
      await db.query('UPDATE tenants SET min_available_ambulances=0 WHERE id=?', [t.id]);
    }

    for (const t of data.tenants) {
      console.log(`\n=== ${t.name} (tenant ${t.id}) ===`);
      for (let i = 0; i < t.drivers.length; i++) {
        const dr = t.drivers[i];
        const pick = t.ambulances[i] || t.ambulances[0]; // distinct ambulance per driver
        if (!pick) { console.log(`✗ ${dr.name}: no ambulance to deploy`); fail++; continue; }

        // clean precondition: this unit + this driver free of any active deployment
        await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE (ambulance_id=? OR driver_id=?) AND status='active'", [pick.id, dr.id]);
        await db.query("UPDATE ambulances SET status='available', current_driver_id=NULL WHERE id=?", [pick.id]);

        const tok = await login(dr.phone);
        const dep = await req('POST','/deployment/deploy/self', { ambulanceId: pick.id }, tok);
        const okDep = dep.status===201 && !!dep.body?.data?.deploymentId;
        const my = await req('GET','/deployment/my', null, tok);
        const okMy = my.status===200 && my.body?.data?.deployment?.ambulance_id===pick.id;
        const und = await req('POST','/deployment/undeploy', {}, tok);
        const okUnd = und.status===200;
        const ok = okDep && okMy && okUnd;
        console.log(`${ok?'✓':'✗'} ${dr.name.padEnd(22)} amb ${String(pick.plate).padEnd(9)} | deploy ${dep.status} | my ${okMy?'ok':'NO'} | undeploy ${und.status}`);
        ok?pass++:fail++;
      }
    }
  } finally {
    // restore floors + leave the test units available (undeploy sets them 'offline')
    for (const t of data.tenants) {
      if (savedFloors[t.id] !== undefined) await db.query('UPDATE tenants SET min_available_ambulances=? WHERE id=?', [savedFloors[t.id], t.id]);
      const ids = (t.ambulances||[]).map(a=>a.id);
      if (ids.length) await db.query(`UPDATE ambulances SET status='available', current_driver_id=NULL WHERE id IN (${ids.map(()=>'?').join(',')}) AND status='offline'`, ids);
    }
  }
  console.log(`\nDEPLOY TEST: ${pass} passed, ${fail} failed`);
  process.exit(fail>0?1:0);
})();
