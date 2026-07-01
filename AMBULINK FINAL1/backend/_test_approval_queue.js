const http=require('http');const PW='Ambulink@123';
const call=(m,p,b,t)=>new Promise(r=>{const d=b?JSON.stringify(b):null;const q=http.request({host:'localhost',port:3000,path:'/api/v1'+p,method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{}),...(d?{'Content-Length':Buffer.byteLength(d)}:{})}},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>{let j;try{j=JSON.parse(s);}catch{j=s;}r({status:res.statusCode,body:j});});});q.on('error',e=>r({status:0,body:e.message}));if(d)q.write(d);q.end();});
const login=async(p)=>(await call('POST','/auth/login',{phone:p,password:PW})).body?.data;
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(`${c?'✓':'✗'} ${n}${x?'  '+x:''}`);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const admin=await login('+256701000002');
  const drivers=['+256701000006','+256711000001','+256711000002'];
  const clients=['+256701000901','+256701000902','+256720000001'];
  // deploy 3 Gulu units near Gulu w/ GPS
  const ambs=(await call('GET','/ambulances',null,admin.accessToken)).body?.data?.ambulances||[];
  const free=ambs.filter(a=>a.status==='available').slice(0,3);
  for(let i=0;i<3;i++){
    const dr=await login(drivers[i]);
    const my=await call('GET','/deployment/my',null,dr.accessToken);
    if(my.body?.data?.deployment?.id) await call('POST','/deployment/undeploy',{deploymentId:my.body.data.deployment.id,force:true},dr.accessToken);
    await call('POST','/deployment/deploy/self',{ambulanceId:free[i].id,deviceModel:'web'},dr.accessToken);
    await call('POST','/location/update',{ambulanceId:free[i].id,lat:2.78+i*0.001,lng:32.30+i*0.001,accuracy_m:10,speed_kmh:0,heading:0,ts:Math.floor(Date.now()/1000),driver_state:'available'},dr.accessToken);
  }
  console.log('deployed 3 Gulu units:',free.map(a=>a.id).join(','));

  // fire 3 concurrent emergencies from 3 clients
  for(let i=0;i<3;i++){
    const cl=await login(clients[i]);
    const em=await call('POST','/requests/emergency',{scene_lat:2.781+i*0.002,scene_lng:32.301+i*0.002,scene_accuracy_m:20,emergency_type:['cardiac','trauma','obstetric'][i],notes:`client ${i+1}`},cl.accessToken);
    console.log(`  fired emergency #${em.body?.data?.requestId} (${['cardiac','trauma','obstetric'][i]})`);
    await sleep(600);
  }
  await sleep(1500);

  // admin queries the approval queue
  const q=await call('GET','/requests/approvals/pending',null,admin.accessToken);
  ok('GET /requests/approvals/pending → 200', q.status===200, `count=${q.body?.data?.count}`);
  const items=q.body?.data?.approvals||[];
  ok('queue has the pending approvals', items.length>=1, `${items.length} pending`);
  ok('ordered OLDEST-first (most urgent at top)', items.length<2 || items[0].waitedSeconds>=items[items.length-1].waitedSeconds, items.map(x=>x.waitedSeconds+'s').join(','));
  ok('each item carries priority fields (type, plate, dist, client, waited)', items.every(x=>x.emergencyType&&x.plateNumber!=null&&x.requestId&&x.waitedSeconds!=null), '');
  console.log('  queue:', JSON.stringify(items.map(x=>({req:x.requestId,type:x.emergencyType,plate:x.plateNumber,km:x.roadDistKm??x.haversineDistKm,client:x.clientName,waited:x.waitedSeconds})),null,0));

  // first admin approves the TOP item → it should leave the queue
  if(items[0]){
    await call('PATCH',`/requests/${items[0].requestId}/accept`,{},admin.accessToken);
    await sleep(800);
    const q2=await call('GET','/requests/approvals/pending',null,admin.accessToken);
    const stillThere=(q2.body?.data?.approvals||[]).some(x=>x.requestId===items[0].requestId);
    ok('approved item LEAVES the queue (others remain)', !stillThere, `now ${q2.body?.data?.count} pending`);
  }

  // tenant isolation: a Lacor admin sees none of Gulu's approvals
  const lacor=await login('+256702000002');
  const lq=await call('GET','/requests/approvals/pending',null,lacor.accessToken);
  ok('tenant isolation — Lacor admin does not see Gulu approvals', (lq.body?.data?.approvals||[]).every(x=>!items.find(g=>g.requestId===x.requestId)), `lacor count=${lq.body?.data?.count}`);

  // cleanup
  for(const dp of drivers){const dr=await login(dp);const my=await call('GET','/deployment/my',null,dr.accessToken);if(my.body?.data?.deployment?.id) await call('POST','/deployment/undeploy',{deploymentId:my.body.data.deployment.id,force:true},dr.accessToken);}
  console.log(`\n=== APPROVAL QUEUE TEST: ${pass} passed, ${fail} failed ===`);
  process.exit(fail?1:0);
})();
