// Verifies the deploy picker (/ambulances/available) shows the DEPLOYABLE pool:
//  - before deploy: all tenant units listed
//  - after driver A deploys unit X: X gone from the pool (others don't see it), rest remain
//  - A sees X via /deployment/my
//  - another driver B sees the pool WITHOUT X (and can pick a different unit)
//  - after A undeploys: X reappears in the pool
const axios = require('axios');
const db = require('./src/config/database');
const BASE = 'http://localhost:3000/api/v1'; const PW = 'Ambulink@2026';
const login = async p => (await axios.post(`${BASE}/auth/login`,{phone:p,password:PW})).data.data.accessToken;
const avail = async tok => (await axios.get(`${BASE}/ambulances/available`,{headers:{Authorization:`Bearer ${tok}`}})).data.data.map(a=>a.id);
(async()=>{
  let pass=0,fail=0;const ok=(c,m)=>{c?pass++:fail++;console.log(`  ${c?'PASS':'FAIL'}  ${m}`);};
  const A='+256770030011', B='+256770030012'; // two Jinja(218) drivers
  // clean: end deployments for 218, set units available
  await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE tenant_id=218 AND status='active'");
  await db.query("UPDATE ambulances SET status='available', current_driver_id=NULL WHERE tenant_id=218 AND is_active=1 AND status<>'maintenance'");
  // set floor 0 so undeploy in the test isn't blocked
  const [tf]=await db.query('SELECT min_available_ambulances FROM tenants WHERE id=218'); const floor=tf.min_available_ambulances;
  await db.query('UPDATE tenants SET min_available_ambulances=0 WHERE id=218');
  try {
    const tokA=await login(A), tokB=await login(B);
    const before=await avail(tokA);
    ok(before.length>=2, `before deploy: pool has all units — ${before.length}`);
    const pick=before[0];

    await axios.post(`${BASE}/deployment/deploy/self`,{ambulanceId:pick},{headers:{Authorization:`Bearer ${tokA}`}});

    const afterA=await avail(tokA);
    ok(!afterA.includes(pick), `deployed unit ${pick} REMOVED from pool (driver A view)`);
    ok(afterA.length===before.length-1, `pool shrank by exactly 1 — ${before.length}→${afterA.length}`);
    const afterB=await avail(tokB);
    ok(!afterB.includes(pick), `deployed unit ${pick} NOT shown to OTHER driver B`);
    ok(afterB.length===before.length-1, `driver B sees the remaining deployable units — ${afterB.length}`);

    const myA=(await axios.get(`${BASE}/deployment/my`,{headers:{Authorization:`Bearer ${tokA}`}})).data.data.deployment;
    ok(myA && myA.ambulance_id===pick, `driver A still sees THEIR deployed unit via /deployment/my — ${myA?.ambulance_id}`);

    // B can deploy a DIFFERENT unit
    const pickB=afterB[0];
    const depB=await axios.post(`${BASE}/deployment/deploy/self`,{ambulanceId:pickB},{headers:{Authorization:`Bearer ${tokB}`}});
    ok(depB.status===201, `driver B deploys a different unit ${pickB} (201)`);

    // A undeploys → unit reappears in pool
    await axios.post(`${BASE}/deployment/undeploy`,{},{headers:{Authorization:`Bearer ${tokA}`}});
    const afterUndeploy=await avail(tokB);
    ok(afterUndeploy.includes(pick), `undeployed unit ${pick} REAPPEARS in the pool`);

    console.log(`\n=== ${pass} passed, ${fail} failed ===`);
  } catch(e){ console.error('ERR', e.response?.data||e.message); }
  finally {
    await db.query("UPDATE deployments SET status='inactive', undeployed_at=NOW() WHERE tenant_id=218 AND status='active'");
    await db.query("UPDATE ambulances SET status='available', current_driver_id=NULL WHERE tenant_id=218 AND is_active=1 AND status<>'maintenance'");
    await db.query('UPDATE tenants SET min_available_ambulances=? WHERE id=218',[floor]);
  }
  process.exit(0);
})();
