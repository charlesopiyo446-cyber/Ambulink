const db = require('./src/config/database');
(async () => {
  for (const t of ['tenants','users','ambulances']) {
    const cols = await db.query(`SHOW COLUMNS FROM ${t}`);
    console.log(`\n=== ${t} ===`);
    console.log(cols.map(c=>`${c.Field} (${c.Type})${c.Null==='NO'?' NOT NULL':''}${c.Default!==null?' def='+c.Default:''}`).join('\n'));
  }
  console.log('\n=== EXISTING TENANTS ===');
  console.table(await db.query('SELECT id,name,type,district,is_active FROM tenants ORDER BY id'));
  console.log('\n=== USER COUNTS BY TENANT/ROLE ===');
  console.table(await db.query("SELECT tenant_id,role,COUNT(*) c FROM users GROUP BY tenant_id,role ORDER BY tenant_id,role"));
  console.log('\n=== AMBULANCE COUNTS ===');
  console.table(await db.query("SELECT tenant_id,COUNT(*) c FROM ambulances GROUP BY tenant_id"));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
