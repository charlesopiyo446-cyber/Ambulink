const http = require('http');
const data = require('./_seed_final_credentials.json');
const PASSWORD = data.password;

const req = (method, path, body, token) => new Promise((resolve) => {
  const d = body ? JSON.stringify(body) : null;
  const r = http.request({ host:'localhost', port:3000, path:'/api/v1'+path, method,
    headers:{ 'Content-Type':'application/json', ...(token?{Authorization:'Bearer '+token}:{}), ...(d?{'Content-Length':Buffer.byteLength(d)}:{}) }},
    res => { let b=''; res.on('data',c=>b+=c); res.on('end',()=>{ let j; try{j=JSON.parse(b);}catch{j=b;} resolve({status:res.statusCode, body:j}); }); });
  r.on('error',e=>resolve({status:0,body:e.message})); if(d) r.write(d); r.end();
});

(async () => {
  const all = [];
  for (const t of data.tenants) {
    for (const a of t.admins)  all.push({ ...a, tenant:t.name, tid:t.id, kind:'admin' });
    for (const dr of t.drivers) all.push({ ...dr, tenant:t.name, tid:t.id, kind:'driver' });
  }
  for (const c of data.clients) all.push({ ...c, tenant:'(national)', tid:null, kind:'client' });

  let pass=0, fail=0;
  const tokenByTid = {};
  console.log('=== LOGIN TEST (password: '+PASSWORD+') ===');
  for (const u of all) {
    const r = await req('POST','/auth/login',{ phone:u.phone, password:PASSWORD });
    const tok = r.body?.data?.accessToken;
    const ok = r.status===200 && !!tok;
    if (ok) { pass++; if (u.kind==='admin' && !tokenByTid[u.tid]) tokenByTid[u.tid]=tok; }
    else { fail++; }
    console.log(`${ok?'✓':'✗'} ${u.kind.padEnd(6)} ${String(u.name).padEnd(22)} ${u.phone}  -> ${r.status}${ok?'':' '+JSON.stringify(r.body).slice(0,90)}`);
  }
  console.log(`\nLOGIN: ${pass} passed, ${fail} failed (total ${all.length})`);

  // tenant isolation: each admin sees only own tenant's ambulances
  console.log('\n=== TENANT ISOLATION (ambulances) ===');
  for (const t of data.tenants) {
    const tok = tokenByTid[t.id];
    const r = await req('GET','/ambulances',null,tok);
    const list = r.body?.data?.ambulances || [];
    const tids = [...new Set(list.map(a=>a.tenantId??a.tenant_id))];
    const ok = list.length>0 && tids.every(x=>x===t.id);
    console.log(`${ok?'✓':'✗'} ${t.name}: sees ${list.length} ambulances, tenants=[${tids.join(',')}] (expected only ${t.id})`);
  }
  process.exit(fail>0?1:0);
})();
