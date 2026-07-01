const http=require('http');const PW='Ambulink@123';
const call=(m,p,b,t)=>new Promise(r=>{const d=b?JSON.stringify(b):null;const q=http.request({host:'localhost',port:3000,path:'/api/v1'+p,method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{}),...(d?{'Content-Length':Buffer.byteLength(d)}:{})}},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>{let j;try{j=JSON.parse(s);}catch{j=s;}r({status:res.statusCode,body:j});});});q.on('error',e=>r({status:0,body:e.message}));if(d)q.write(d);q.end();});
const login=async(p)=>(await call('POST','/auth/login',{phone:p,password:PW})).body?.data?.accessToken;
let pass=0,fail=0; const ok=(n,c)=>{c?pass++:fail++;console.log(`${c?'✓':'✗'} ${n}`);};

(async()=>{
  // --- Tenant 1 (Gulu) deploy + coarse fix ---
  const dr1=await login('+256701000006'), ad1=await login('+256701000002');
  const ad2=await login('+256702000002'); // Lacor admin (other tenant)
  const cl=await login('+256701000901');  // a client

  const ambs=(await call('GET','/ambulances',null,ad1)).body?.data?.ambulances||[];
  const amb=ambs.find(a=>a.id===22)||ambs.find(a=>a.status!=='maintenance');
  const my=await call('GET','/deployment/my',null,dr1);
  if(my.body?.data?.deployment?.id) await call('POST','/deployment/undeploy',{deploymentId:my.body.data.deploymentId,force:true},dr1);
  const dep=await call('POST','/deployment/deploy/self',{ambulanceId:amb.id,deviceId:'sim'},dr1);
  ok(`driver self-deploy amb ${amb.id} (status ${dep.status})`, dep.status===201||dep.status===200);

  const now=Math.floor(Date.now()/1000);
  // 1. high-accuracy still works
  const good=await call('POST','/location/update',{ambulanceId:amb.id,lat:2.7800,lng:32.2995,accuracy_m:12,speed_kmh:0,heading:0,ts:now,driver_state:'available'},dr1);
  ok('high-accuracy 12m fix accepted (200)', good.status===200);
  // 2. coarse fix now accepted
  const coarse=await call('POST','/location/update',{ambulanceId:amb.id,lat:2.7815,lng:32.3010,accuracy_m:850,speed_kmh:0,heading:0,ts:now+1,driver_state:'available'},dr1);
  ok('coarse 850m fix accepted (200, was 400/422 before)', coarse.status===200);
  // 3. boundary just under ceiling
  const edge=await call('POST','/location/update',{ambulanceId:amb.id,lat:2.7815,lng:32.3010,accuracy_m:1999,speed_kmh:0,heading:0,ts:now+2,driver_state:'available'},dr1);
  ok('1999m fix accepted (just under 2000 ceiling)', edge.status===200);
  // 4. garbage rejected
  const bad=await call('POST','/location/update',{ambulanceId:amb.id,lat:2.7815,lng:32.3010,accuracy_m:5000,speed_kmh:0,heading:0,ts:now+3,driver_state:'available'},dr1);
  ok('garbage 5000m fix rejected (400/422)', bad.status===400||bad.status===422);
  // 5. negative rejected
  const neg=await call('POST','/location/update',{ambulanceId:amb.id,lat:2.7815,lng:32.3010,accuracy_m:-5,speed_kmh:0,heading:0,ts:now+4,driver_state:'available'},dr1);
  ok('negative accuracy rejected (400/422)', neg.status===400||neg.status===422);

  // 6. pin shows on OWN tenant fleet map
  const f1=(await call('GET','/location/fleet',null,ad1)).body?.data||[];
  const mine=f1.find(l=>String(l.ambulanceId)===String(amb.id));
  ok(`amb ${amb.id} pinned on Gulu fleet map at ~real coords`, !!mine && Math.abs(mine.lat-2.7815)<0.01);
  // 7. NOT visible to other tenant (isolation)
  const f2=(await call('GET','/location/fleet',null,ad2)).body?.data||[];
  ok('pin NOT visible to Lacor admin (tenant isolation)', !f2.some(l=>String(l.ambulanceId)===String(amb.id)));

  // 8. client coarse location accepted (previously capped at 100m)
  // need an active request for this client+amb; just test the validator accepts coarse
  const clLoc=await call('POST','/location/client-update',{requestId:999999,lat:2.78,lng:32.30,accuracy_m:600,ts:now},cl);
  ok('client coarse 600m location passes validation (not 400 VALIDATION)', clLoc.status!==400 || !/VALIDATION/.test(JSON.stringify(clLoc.body)));

  // cleanup
  const my2=await call('GET','/deployment/my',null,dr1);
  if(my2.body?.data?.deployment?.id) await call('POST','/deployment/undeploy',{deploymentId:my2.body.data.deploymentId,force:true},dr1);

  console.log(`\n=== COARSE-GPS FLEET TEST: ${pass} passed, ${fail} failed ===`);
  process.exit(fail?1:0);
})();
