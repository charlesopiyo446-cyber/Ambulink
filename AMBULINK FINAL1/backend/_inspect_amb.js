const db = require('./src/config/database');
(async () => {
  const cols = await db.query("SHOW COLUMNS FROM ambulances");
  console.log('AMB COLS:', cols.map(c=>c.Field).join(', '));
  const amb = await db.query("SELECT id,plate_number,status,tenant_id FROM ambulances WHERE tenant_id=1 ORDER BY id");
  console.log('AMBULANCES tenant 1:'); console.table(amb);
  const dep = await db.query("SHOW COLUMNS FROM deployments");
  console.log('DEPLOY COLS:', dep.map(c=>c.Field).join(', '));
  const ad = await db.query("SELECT id,ambulance_id,driver_id,status FROM deployments WHERE status='active'");
  console.log('ACTIVE deployments:'); console.table(ad);
  setTimeout(()=>process.exit(0),300);
})().catch(e=>{console.error(e);process.exit(1);});
