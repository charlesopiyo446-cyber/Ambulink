const http = require('http');
const data = require('./_seed_final_credentials.json');
const P = data.password;
const req = (m,p,b,t)=>new Promise(r=>{const d=b?JSON.stringify(b):null;const q=http.request({host:'localhost',port:3000,path:'/api/v1'+p,method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{}),...(d?{'Content-Length':Buffer.byteLength(d)}:{})}},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>{let j;try{j=JSON.parse(s);}catch{j=s;}r({status:res.statusCode,body:j});});});q.on('error',e=>r({status:0,body:e.message}));if(d)q.write(d);q.end();});
const login = async p => (await req('POST','/auth/login',{phone:p,password:P})).body?.data?.accessToken;

(async () => {
  let listOk=0, listBad=0, deployOk=0, deployBad=0;
  const deployedAmb = [];
  for (const t of data.tenants) {
    console.log(`\n=== ${t.name} (tenant ${t.id}) ===`);
    // every driver sees 5 choosable ambulances
    for (const dr of t.drivers) {
      const tok = await login(dr.phone);
      const av = await req('GET','/ambulances/available',null,tok);
      const arr = Array.isArray(av.body?.data)?av.body.data:(av.body?.data?.ambulances||[]);
      const mine = arr.filter(a=>(a.tenantId??a.tenant_id)===t.id);
      const ok = mine.length>=5;
      console.log(`  ${ok?'✓':'✗'} ${dr.name.padEnd(22)} sees ${mine.length} available to choose`);
      ok?listOk++:listBad++;
    }
    // prove deploy (choose) works for first driver
    const dr = t.drivers[0];
    const tok = await login(dr.phone);
    const av = await req('GET','/ambulances/available',null,tok);
    const arr = Array.isArray(av.body?.data)?av.body.data:(av.body?.data?.ambulances||[]);
    const pick = arr.filter(a=>(a.tenantId??a.tenant_id)===t.id)[0];
    const dep = await req('POST','/deployment/deploy/self',{ambulanceId:pick.id},tok);
    const ok = dep.status===201 && dep.body?.data?.deploymentId;
    console.log(`  ${ok?'✓':'✗'} ${dr.name} CHOOSE+DEPLOY ${pick.plateNumber??pick.plate_number} -> ${dep.status}`);
    ok?deployOk++:deployBad++;
    if (ok) deployedAmb.push(pick.plateNumber??pick.plate_number);
  }
  console.log(`\nLIST: ${listOk} ok / ${listBad} bad   DEPLOY(choose): ${deployOk} ok / ${deployBad} bad`);
  console.log('Deployed for proof (will be reset to available):', deployedAmb.join(', '));
  process.exit(0);
})();
