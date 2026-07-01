const http=require('http');const PW='Ambulink@123';
const call=(m,p,b,t)=>new Promise(r=>{const d=b?JSON.stringify(b):null;const q=http.request({host:'localhost',port:3000,path:'/api/v1'+p,method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{}),...(d?{'Content-Length':Buffer.byteLength(d)}:{})}},res=>{let s='';res.on('data',c=>s+=c);res.on('end',()=>{let j;try{j=JSON.parse(s);}catch{j=s;}r({status:res.statusCode,body:j});});});q.on('error',e=>r({status:0,body:e.message}));if(d)q.write(d);q.end();});
const login=async(p)=>(await call('POST','/auth/login',{phone:p,password:PW})).body?.data;
let pass=0,fail=0;const ok=(n,c,x='')=>{c?pass++:fail++;console.log(`${c?'✓':'✗'} ${n}${x?'  '+x:''}`);};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
  const drv=await login('+256701000006'), cl=await login('+256701000901'), adm=await login('+256701000002');
  // scene near Gulu
  const scene={lat:2.7800,lng:32.2995};
  console.log('--- HOSPITAL RECOMMENDATION ---');
  const recCard=await call('GET',`/hospitals/recommend?emergencyType=cardiac&lat=${scene.lat}&lng=${scene.lng}`,null,drv.accessToken);
  ok('recommend cardiac → 200 with a hospital', recCard.status===200 && recCard.body?.data?.hospital, JSON.stringify(recCard.body?.data?.hospital&&{name:recCard.body.data.hospital.name,km:recCard.body.data.hospital.distanceKm,canTreat:recCard.body.data.hospital.canTreat}));
  ok('recommended hospital CAN treat cardiac', recCard.body?.data?.hospital?.canTreat===true && recCard.body?.data?.hospital?.services?.includes('cardiac'));
  const recOb=await call('GET',`/hospitals/recommend?emergencyType=obstetric&lat=${scene.lat}&lng=${scene.lng}`,null,drv.accessToken);
  ok('recommend obstetric → a maternity hospital', recOb.body?.data?.hospital?.services?.includes('maternity'), recOb.body?.data?.hospital?.name);
  const list=await call('GET',`/hospitals?lat=${scene.lat}&lng=${scene.lng}&emergencyType=cardiac`,null,drv.accessToken);
  ok('list hospitals ranked (can-treat first, nearest)', (list.body?.data?.hospitals||[]).length>=3 && list.body.data.hospitals[0].canTreat, `${list.body?.data?.count} hospitals; top=${list.body?.data?.hospitals?.[0]?.name} ${list.body?.data?.hospitals?.[0]?.distanceKm}km`);

  console.log('\n--- SET DESTINATION on an in-progress emergency ---');
  // deploy driver + create emergency + approve + driver-accept so there is an active assignment
  const ambs=(await call('GET','/ambulances',null,adm.accessToken)).body?.data?.ambulances||[];
  const amb=ambs.find(a=>a.status==='available');
  const my=await call('GET','/deployment/my',null,drv.accessToken);
  if(my.body?.data?.deployment?.id) await call('POST','/deployment/undeploy',{deploymentId:my.body.data.deployment.id,force:true},drv.accessToken);
  await call('POST','/deployment/deploy/self',{ambulanceId:amb.id,deviceModel:'web'},drv.accessToken);
  await call('POST','/location/update',{ambulanceId:amb.id,lat:2.805,lng:32.318,accuracy_m:10,speed_kmh:0,heading:0,ts:Math.floor(Date.now()/1000),driver_state:'available'},drv.accessToken);
  const em=await call('POST','/requests/emergency',{scene_lat:scene.lat,scene_lng:scene.lng,scene_accuracy_m:20,emergency_type:'cardiac'},cl.accessToken);
  const reqId=em.body?.data?.requestId;
  await sleep(1200);
  await call('PATCH',`/requests/${reqId}/accept`,{},adm.accessToken); // admin approve
  await sleep(600);
  await call('PATCH',`/requests/${reqId}/driver-accept`,{},drv.accessToken); // driver confirm
  await sleep(400);
  // set destination by recommended hospital id
  const hid=recCard.body?.data?.hospital?.id;
  const setRes=await call('PATCH',`/requests/${reqId}/destination`,{hospitalTenantId:hid},drv.accessToken);
  ok('driver sets destination hospital → 200', setRes.status===200, `hospital=${setRes.body?.data?.hospitalName} ${setRes.body?.data?.destinationLat},${setRes.body?.data?.destinationLng}`);
  // verify persisted on request
  const det=(await call('GET',`/requests/${reqId}`,null,adm.accessToken)).body?.data;
  ok('destination persisted on request', det?.destination_lat!=null && det?.destination_address, `${det?.destination_address} (${det?.destination_lat},${det?.destination_lng})`);
  // route ambulance → hospital works via directions proxy
  const dir=await call('GET',`/location/directions?originLat=${scene.lat}&originLng=${scene.lng}&destLat=${det.destination_lat}&destLng=${det.destination_lng}`,null,drv.accessToken);
  ok('ambulance→hospital route + ETA available', dir.body?.data?.distanceKm!=null && dir.body?.data?.etaMinutes!=null, `${dir.body?.data?.distanceKm}km ETA ${dir.body?.data?.etaMinutes}min`);
  // custom map-pick destination
  const setCustom=await call('PATCH',`/requests/${reqId}/destination`,{destinationLat:2.79,destinationLng:32.29,destinationAddress:'Private Clinic (map pin)'},drv.accessToken);
  ok('driver can set a CUSTOM map-pick destination', setCustom.status===200, setCustom.body?.data?.destinationAddress);

  // cleanup
  const my2=await call('GET','/deployment/my',null,drv.accessToken);
  if(my2.body?.data?.deployment?.id) await call('POST','/deployment/undeploy',{deploymentId:my2.body.data.deployment.id,force:true},drv.accessToken);
  console.log(`\n=== HOSPITAL DESTINATION TEST: ${pass} passed, ${fail} failed ===`);
  process.exit(fail?1:0);
})();
