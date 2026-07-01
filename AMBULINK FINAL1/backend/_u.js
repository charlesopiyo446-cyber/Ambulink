const db=require('./src/config/database');(async()=>{
const [u]=await db.query("SELECT id,full_name,role,tenant_id,phone FROM users WHERE id=502");
console.log('approver (id 502):',JSON.stringify(u));
console.log('assignments #1149:',JSON.stringify(await db.query("SELECT id,status,driver_id,accepted_at FROM dispatch_assignments WHERE request_id=1149 ORDER BY id")));
process.exit(0);})().catch(e=>{console.error(e.message);process.exit(1);});
