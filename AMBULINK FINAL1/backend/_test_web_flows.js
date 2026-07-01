/** Reproduces the web driver-deploy and client-booking flows end to end. */
const http=require('http');
function req(m,p,b,t){return new Promise(r=>{const d=b?JSON.stringify(b):null;const q=http.request({hostname:'localhost',port:3000,path:'/api/v1'+p,method:m,headers:{'Content-Type':'application/json',...(t?{Authorization:'Bearer '+t}:{})}},s=>{let x='';s.on('data',c=>x+=c);s.on('end',()=>{try{r({status:s.statusCode,body:JSON.parse(x)})}catch{r({status:s.statusCode,body:x})}})});if(d)q.write(d);q.end()})}
const login=async p=>(await req('POST','/auth/login',{p:0,phone:p,password:'Password123!'}.phone?undefined:0)) ;
const tok=async p=>(await req('POST','/auth/login',{phone:p,password:'Password123!'})).body.data?.accessToken;
let pass=0,fail=0; const ok=(n,c,x)=>{console.log(`  ${c?'PASS':'FAIL'}  ${n}${x?'  — '+x:''}`);c?pass++:fail++;};
(async()=>{
  console.log('=== WEB DRIVER DEPLOY FLOW ===');
  const DR=await tok('+256771000012'); // driver 7
  ok('driver login',!!DR);
  await req('POST','/deployment/undeploy',{},DR).catch(()=>{});
  const amb=await req('GET','/ambulances',null,DR);
  const list=amb.body?.data?.ambulances||[];
  // web filters: active, not maintenance, not currently deployed (snake here since raw HTTP)
  const deployable=list.filter(a=>a.is_active!==0 && a.status!=='maintenance' && !a.current_driver_id);
  ok('GET /ambulances returns list',list.length>0,'total='+list.length);
  ok('at least one DEPLOYABLE ambulance for dropdown',deployable.length>0,'deployable='+deployable.length+' of '+list.length);
  const pick=deployable[0];
  const dep=await req('POST','/deployment/deploy/self',{ambulanceId:pick.id,deviceModel:'web'},DR);
  ok('deploy/self succeeds (201)',dep.status===201,'amb '+pick?.id+' status '+dep.status);
  // deploy again while already deployed → real error surfaces
  const dep2=await req('POST','/deployment/deploy/self',{ambulanceId:pick.id,deviceModel:'web'},DR);
  ok('second deploy rejected with a REAL message',dep2.status>=400 && !!dep2.body?.error?.message, 'status '+dep2.status+' msg="'+(dep2.body?.error?.message||'')+'"');
  await req('POST','/deployment/undeploy',{},DR);

  console.log('\n=== WEB CLIENT BOOKING FLOW ===');
  const CL=await tok('+256771000020');
  ok('client login',!!CL);
  const tn=await req('GET','/tenants',null,CL);
  const tlist=tn.body?.data?.tenants||[];
  ok('client can list providers',tn.status===200 && tlist.length>0,'count='+tlist.length);
  const book=await req('POST','/requests/non-emergency',{destination_address:'Gulu Hospital',payment_method:'cash',preferred_tenant_id:tlist[0]?.id,notes:'web test'},CL);
  ok('booking WITHOUT location succeeds (201)',book.status===201,'status '+book.status+' '+JSON.stringify(book.body?.error||''));
  console.log(`\n=== ${pass} passed  ${fail} failed ===`);
  process.exit(fail?1:0);
})();
