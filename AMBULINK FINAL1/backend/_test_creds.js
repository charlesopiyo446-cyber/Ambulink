const http = require('http');
const PASSWORD = 'Ambulink@123';
const req = (method, path, body, token) => new Promise((resolve) => {
  const data = body ? JSON.stringify(body) : null;
  const r = http.request({ host:'localhost', port:3000, path:'/api/v1'+path, method,
    headers:{ 'Content-Type':'application/json', ...(token?{Authorization:'Bearer '+token}:{}) , ...(data?{'Content-Length':Buffer.byteLength(data)}:{}) }},
    res => { let d=''; res.on('data',c=>d+=c); res.on('end',()=>{ let j; try{j=JSON.parse(d);}catch{j=d;} resolve({status:res.statusCode, body:j}); }); });
  r.on('error',e=>resolve({status:0,body:e.message})); if(data) r.write(data); r.end();
});

const accounts = [
  ['super_admin','ALL','+256701000000'],
  ['hospital_sysadmin',1,'+256701000001'],['hospital_admin',1,'+256701000002'],['dispatcher',1,'+256701000003'],
  ['report_analyst',1,'+256701000004'],['fleet_manager',1,'+256701000005'],['driver',1,'+256701000006'],
  ['hospital_sysadmin',2,'+256702000001'],['hospital_admin',2,'+256702000002'],['dispatcher',2,'+256702000003'],
  ['report_analyst',2,'+256702000004'],['fleet_manager',2,'+256702000005'],['driver',2,'+256702000006'],
  ['hospital_sysadmin',3,'+256703000001'],['hospital_admin',3,'+256703000002'],['dispatcher',3,'+256703000003'],
  ['report_analyst',3,'+256703000004'],['fleet_manager',3,'+256703000005'],['driver',3,'+256703000006'],
  ['client',1,'+256701000901'],['client',2,'+256701000902'],
];

(async () => {
  const tokens = {};
  let pass=0, fail=0;
  console.log('=== LOGIN TEST ===');
  for (const [role,t,phone] of accounts) {
    const r = await req('POST','/auth/login',{ phone, password: PASSWORD });
    const ok = r.status===200 && r.body?.data?.accessToken;
    if (ok) { pass++; tokens[phone]={token:r.body.data.accessToken, role, t, user:r.body.data.user}; }
    else fail++;
    console.log(`${ok?'✓':'✗'} ${role.padEnd(18)} t${t}  ${phone}  -> ${r.status} ${ok?'role='+r.body.data.user.role+' tenant='+(r.body.data.user.tenantId??r.body.data.user.tenant_id??'null'):JSON.stringify(r.body).slice(0,80)}`);
  }
  console.log(`\nLOGIN: ${pass} passed, ${fail} failed`);

  // === MULTI-TENANCY ISOLATION TEST ===
  console.log('\n=== TENANT ISOLATION TEST ===');
  const gulu = tokens['+256701000002']; // Gulu admin
  const lacor = tokens['+256702000002']; // Lacor admin
  const ga = await req('GET','/ambulances',null,gulu.token);
  const la = await req('GET','/ambulances',null,lacor.token);
  const gIds = (ga.body?.data?.ambulances||[]).map(a=>a.tenantId??a.tenant_id);
  const lIds = (la.body?.data?.ambulances||[]).map(a=>a.tenantId??a.tenant_id);
  const gOnly1 = gIds.every(id=>id===1) ;
  const lOnly2 = lIds.every(id=>id===2);
  console.log(`Gulu admin sees ${gIds.length} ambulances, all tenant 1? ${gOnly1?'✓ YES':'✗ NO ('+[...new Set(gIds)]+')'}`);
  console.log(`Lacor admin sees ${lIds.length} ambulances, all tenant 2? ${lOnly2?'✓ YES':'✗ NO ('+[...new Set(lIds)]+')'}`);

  // Super admin should be able to act across tenants (god mode)
  const sa = tokens['+256701000000'];
  const saAll = await req('GET','/ambulances',null,sa.token);
  const saTenants = [...new Set((saAll.body?.data?.ambulances||[]).map(a=>a.tenantId??a.tenant_id))];
  console.log(`Super admin sees ambulances across tenants: ${saTenants.join(', ')||'(none/needs X-Act-As-Tenant)'}`);
  process.exit(0);
})();
