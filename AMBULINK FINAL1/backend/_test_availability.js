const http=require('http');
function req(m,p,b,t){return new Promise(r=>{const d=b?JSON.stringify(b):null;const q=http.request({hostname:'localhost',port:3000,path:'/api/v1'+p,method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})}},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>{try{r({status:s.statusCode,body:JSON.parse(x)})}catch{r({status:s.statusCode,body:x})}})});if(d)q.write(d);q.end()})}
const tok=async p=>(await req('POST','/auth/login',{phone:p,password:'Password123!'})).body.data?.accessToken;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
let pass=0,fail=0; const ok=(n,c,x)=>{console.log(`  ${c?'PASS':'FAIL'}  ${n}${x?'  — '+x:''}`);c?pass++:fail++;};
(async()=>{
  console.log('=== Q1: web/mobile deploy → available to clients (GPS accuracy 120m) ===');
  const DR=await tok('+256771000012'); const CL=await tok('+256771000020');
  await req('POST','/deployment/undeploy',{},DR).catch(()=>{});
  // find a deployable ambulance (web flow)
  const list=(await req('GET','/ambulances',null,DR)).body?.data?.ambulances||[];
  const amb=list.find(a=>a.status!=='maintenance' && !a.current_driver_id && a.is_active!==0);
  const dep=await req('POST','/deployment/deploy/self',{ambulanceId:amb.id,deviceModel:'web'},DR);
  ok('driver deploys (web flow)',dep.status===201,'amb '+amb.id);
  // post GPS with 120m accuracy (was dropped by old 50m web gate; backend gate=150 accepts)
  const gps=await req('POST','/location/update',{ambulanceId:amb.id,lat:0.347,lng:32.582,accuracy_m:120,speed_kmh:0,heading:0,ts:Math.floor(Date.now()/1000)},DR);
  ok('GPS @120m accuracy ACCEPTED by backend (not dropped)',gps.status===200,'status '+gps.status);
  // shows on fleet map (available)
  const HA=await tok('+256771000001');
  const fleet=(await req('GET','/location/fleet',null,HA)).body?.data||[];
  ok('deployed unit appears on fleet map (visible/available)',fleet.some(f=>Number(f.ambulanceId)===amb.id),'fleet='+fleet.length);
  // client SOS → unit is selected (available to clients)
  const sos=await req('POST','/requests/emergency',{scene_lat:0.3471,scene_lng:32.5821,emergency_type:'general'},CL);
  const reqId=sos.body.data?.requestId; await sleep(1500);
  const as=(await req('GET',`/requests/${reqId}`,null,HA)).body?.data?.assignments||[];
  ok('client SOS picks the web-deployed unit (driver available to clients)',as.some(a=>Number(a.ambulance_id ?? a.ambulanceId)===amb.id),'assignments='+JSON.stringify(as.map(a=>({amb:a.ambulance_id??a.ambulanceId,st:a.status}))));
  await req('PATCH',`/requests/${reqId}/cancel`,{reason:'test'},HA).catch(()=>{});

  console.log('\n=== Q2: admin available to clients when NOT busy ===');
  let av=await req('GET','/users/me/availability',null,HA);
  ok('admin available by default',av.body?.data?.available===true,JSON.stringify(av.body?.data));
  let setb=await req('PATCH','/users/me/availability',{available:false},HA);
  ok('admin can mark BUSY (200)',setb.status===200);
  av=await req('GET','/users/me/availability',null,HA);
  ok('availability reflects BUSY (not reachable)',av.body?.data?.available===false,JSON.stringify(av.body?.data));
  let seta=await req('PATCH','/users/me/availability',{available:true},HA);
  av=await req('GET','/users/me/availability',null,HA);
  ok('admin back to AVAILABLE for clients',av.body?.data?.available===true,JSON.stringify(av.body?.data));

  await req('POST','/deployment/undeploy',{},DR).catch(()=>{});
  console.log(`\n=== ${pass} passed  ${fail} failed ===`); process.exit(fail?1:0);
})();
