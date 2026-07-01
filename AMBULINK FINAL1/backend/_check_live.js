const db=require('./src/config/database');(async()=>{
  const rows=await db.query(
    `SELECT r.id,r.status,r.request_type,r.emergency_type,r.scene_lat,r.scene_lng,r.created_at,
            u.full_name client, u.phone
       FROM dispatch_requests r JOIN users u ON u.id=r.client_id
      WHERE r.request_type='emergency' AND r.created_at > (NOW() - INTERVAL 10 MINUTE)
      ORDER BY r.id DESC LIMIT 5`);
  for(const r of rows){
    console.log(`\nREQ #${r.id} [${r.status}] ${r.emergency_type} | client=${r.client} ${r.phone} | scene=${r.scene_lat},${r.scene_lng} | ${r.created_at}`);
    const asg=await db.query(
      `SELECT a.id,a.status,a.ambulance_id,amb.plate_number,amb.tenant_id,t.name tenant
         FROM dispatch_assignments a JOIN ambulances amb ON amb.id=a.ambulance_id
         JOIN tenants t ON t.id=amb.tenant_id
        WHERE a.request_id=? ORDER BY a.id DESC`,[r.id]);
    for(const a of asg) console.log(`   asg${a.id} [${a.status}] ${a.plate_number} (amb ${a.ambulance_id}) -> tenant ${a.tenant_id} ${a.tenant}`);
    const apr=await db.query(`SELECT tenant_id,status FROM request_tenant_approvals WHERE request_id=?`,[r.id]);
    if(apr.length) console.log('   approvals:',apr.map(x=>`t${x.tenant_id}:${x.status}`).join(', '));
  }
  process.exit(0);
})().catch(e=>{console.error(e.message);process.exit(1);});
