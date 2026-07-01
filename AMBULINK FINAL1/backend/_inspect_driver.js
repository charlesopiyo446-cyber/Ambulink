const db = require('./src/config/database');
(async () => {
  const cols = await db.query("SHOW COLUMNS FROM users");
  console.log('USER COLS:', cols.map(c=>c.Field).join(', '));
  const u = await db.query("SELECT id,phone,role,tenant_id FROM users WHERE phone IN ('+256701000006','+256701000002','+256701000901') ORDER BY phone");
  console.log('USERS:'); console.table(u);
  const drv = u.find(x=>x.phone==='+256701000006');
  if (drv) {
    const amb = await db.query("SELECT id,plate_number,status,assigned_driver_id,tenant_id FROM ambulances WHERE tenant_id=?", [drv.tenant_id]);
    console.log('AMBULANCES in tenant '+drv.tenant_id+':'); console.table(amb);
    const dep = await db.query("SELECT id,ambulance_id,driver_id,status FROM deployments WHERE status='active' AND tenant_id=?", [drv.tenant_id]);
    console.log('ACTIVE deployments:'); console.table(dep);
  }
  setTimeout(()=>process.exit(0),300);
})().catch(e=>{console.error(e);process.exit(1);});
