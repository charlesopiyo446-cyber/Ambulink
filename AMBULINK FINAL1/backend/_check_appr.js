const db=require('./src/config/database');(async()=>{
  console.log('cols:', (await db.query("SHOW COLUMNS FROM request_tenant_approvals")).map(c=>c.Field).join(', '));
  console.log('\napprovals for #1149:', JSON.stringify(await db.query("SELECT * FROM request_tenant_approvals WHERE request_id=1149")));
  const [r]=await db.query("SELECT id,status,updated_at,TIMESTAMPDIFF(SECOND,created_at,NOW()) age_s FROM dispatch_requests WHERE id=1149");
  console.log('\nrequest #1149:', JSON.stringify(r));
  console.log('assignments:', JSON.stringify(await db.query("SELECT id,status,approval_required,approved_by,approved_at,expires_at FROM dispatch_assignments WHERE request_id=1149 ORDER BY id")));
  process.exit(0);
})().catch(e=>{console.error(e.message);process.exit(1);});
