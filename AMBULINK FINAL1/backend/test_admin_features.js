const http=require('http');
let pass=0,fail=0;
function req(m,p,b,t){return new Promise((res,rej)=>{const pd=b?JSON.stringify(b):null;const o={hostname:'localhost',port:3000,path:'/api/v1'+p,method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})}};const r=http.request(o,x=>{let d='';x.on('data',c=>d+=c);x.on('end',()=>{try{res({s:x.statusCode,b:JSON.parse(d)})}catch{res({s:x.statusCode,b:d})}})});r.on('error',rej);if(pd)r.write(pd);r.end()})}
const login=async p=>(await req('POST','/auth/login',{phone:p,password:'Password123!'})).b.data?.accessToken;
const chk=(l,ok,x='')=>{console.log(`  ${ok?'PASS':'FAIL'}  ${l}${x?' — '+x:''}`);ok?pass++:fail++;};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  console.log('=== Admin availability + incident-exclusion test ===\n');
  const HA=await login('+256771000001'), DR=await login('+256771000010'), CL=await login('+256771000020'), FM=await login('+256771000003');
  const AMB=22;

  // ---- Admin availability toggle ----
  let r=await req('GET','/users/me/availability',null,HA); chk('GET availability → 200', r.s===200, `available=${r.b.data?.available}`);
  r=await req('PATCH','/users/me/availability',{available:false},HA); chk('PATCH busy → available=false', r.s===200 && r.b.data?.available===false);
  r=await req('GET','/users/me/availability',null,HA); chk('GET reflects busy', r.b.data?.available===false);
  r=await req('PATCH','/users/me/availability',{available:true},HA); chk('PATCH available → true', r.s===200 && r.b.data?.available===true);
  r=await req('GET','/users/me/availability',null,HA); chk('GET reflects available', r.b.data?.available===true);
  // RBAC: client cannot toggle
  r=await req('PATCH','/users/me/availability',{available:false},CL); chk('client forbidden from availability → 403', r.s===403, `got ${r.s}`);

  // ---- Incident-based dispatch exclusion ----
  // reset amb22 available + fresh GPS so it's the sole candidate
  await req('PATCH',`/ambulances/${AMB}/status`,{status:'available'},FM);
  const lst=await req('GET','/requests?limit=5',null,CL); for(const x of (lst.b.data?.requests||[])){ if(['pending','partially_accepted','in_progress','accepted','pending_no_units'].includes(x.status)) await req('PATCH',`/requests/${x.id}/cancel`,{reason:'reset'},CL); }
  await req('POST','/location/update',{ambulanceId:AMB,lat:0.34760,lng:32.58250,heading:0,speed_kmh:0,accuracy_m:8,ts:Math.floor(Date.now()/1000),driver_state:'available'},DR);
  // report a HIGH incident on amb22 → should make it unusable for dispatch
  const inc=await req('POST','/incidents',{ambulance_id:AMB,incident_type:'breakdown',severity:'high',description:'Engine failure makes the vehicle unusable for dispatch right now.'},DR);
  chk('driver reports HIGH incident → 201', inc.s===201, `id=${inc.b.data?.id}`);
  const incId=inc.b.data?.id;
  await sleep(400);
  // fire emergency near amb22 — amb22 must be EXCLUDED (sole unit) → no assignment
  const em1=await req('POST','/requests/emergency',{scene_lat:0.348,scene_lng:32.583,scene_accuracy_m:10,emergency_type:'cardiac',ambulances_needed:1,notes:'excl test'},CL);
  await sleep(1500);
  const det1=await req('GET',`/requests/${em1.b.data?.requestId}`,null,FM);
  const asn1=(det1.b.data?.assignments||[]).filter(a=>Number(a.ambulance_id)===AMB);
  chk('flagged ambulance NOT dispatched (excluded)', asn1.length===0, `assignments to amb22=${asn1.length}, reqStatus=${det1.b.data?.status}`);
  await req('PATCH',`/requests/${em1.b.data?.requestId}/cancel`,{reason:'reset'},CL).catch(()=>{});

  // resolve ALL open high/critical incidents on amb22 → usable again
  const allInc=await req('GET','/incidents?limit=100',null,FM);
  for(const i of (allInc.b.data?.incidents||[])){ if(Number(i.ambulance_id)===AMB && ['high','critical'].includes(i.severity) && !['resolved','closed'].includes(i.resolution_status)){ await req('PATCH',`/incidents/${i.id}/status`,{resolution_status:'resolved',resolution_notes:'cleared for test'},FM); } }
  // Ensure amb22 has a fresh ACTIVE deployment (this shared test env may have ended it)
  await req('POST','/deployment/deploy/self',{ambulanceId:AMB},DR);
  await req('PATCH',`/ambulances/${AMB}/status`,{status:'available'},FM);
  await req('POST','/location/update',{ambulanceId:AMB,lat:0.34760,lng:32.58250,heading:0,speed_kmh:0,accuracy_m:8,ts:Math.floor(Date.now()/1000),driver_state:'available'},DR);
  await sleep(400);
  const em2=await req('POST','/requests/emergency',{scene_lat:0.348,scene_lng:32.583,scene_accuracy_m:10,emergency_type:'cardiac',ambulances_needed:1,notes:'recovered test'},CL);
  await sleep(1500);
  const det2=await req('GET',`/requests/${em2.b.data?.requestId}`,null,FM);
  const asn2=(det2.b.data?.assignments||[]).filter(a=>Number(a.ambulance_id)===AMB);
  chk('after incident resolved, ambulance dispatchable again', asn2.length>=1, `assignments to amb22=${asn2.length}`);
  await req('PATCH',`/requests/${em2.b.data?.requestId}/cancel`,{reason:'reset'},CL).catch(()=>{});

  console.log(`\n=== ${pass} passed  ${fail} failed ===`);
  process.exit(fail?1:0);
})();
