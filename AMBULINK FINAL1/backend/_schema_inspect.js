require('dotenv').config();
const mysql = require('mysql2/promise');
(async () => {
  const c = await mysql.createConnection({
    host: process.env.DB_HOST, port: process.env.DB_PORT,
    user: process.env.DB_USER, password: process.env.DB_PASSWORD, database: process.env.DB_NAME,
  });
  const q = async (sql) => (await c.query(sql))[0];
  const dr = await q("SELECT COLUMN_NAME,IS_NULLABLE,COLUMN_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='dispatch_requests' AND COLUMN_NAME IN ('scene_lat','scene_lng','status','lead_admin_id','payment_status','request_type','preferred_tenant_id')");
  console.log('dispatch_requests:', JSON.stringify(dr, null, 1));
  const da = await q("SELECT COLUMN_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='dispatch_assignments' AND COLUMN_NAME='status'");
  console.log('assignments.status:', da[0].COLUMN_TYPE);
  const tn = await q("SELECT COLUMN_NAME,COLUMN_TYPE FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='tenants' AND COLUMN_NAME IN ('service_billing_policy','rate_card','type')");
  console.log('tenants:', JSON.stringify(tn));
  const rta = await q("SELECT COUNT(*) c FROM information_schema.tables WHERE table_schema=DATABASE() AND table_name='request_tenant_approvals'");
  console.log('request_tenant_approvals exists:', rta[0].c);
  await c.end();
})().catch(e => { console.error('ERR', e.message); process.exit(1); });
