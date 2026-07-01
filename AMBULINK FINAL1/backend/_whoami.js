const db = require('./src/config/database');
(async () => {
  // find audit-style tables
  const tbls = await db.query("SHOW TABLES");
  const key = Object.keys(tbls[0])[0];
  const names = tbls.map(r=>r[key]);
  const auditT = names.find(n=>/audit/i.test(n));
  console.log('audit table:', auditT || '(none)');
  if (auditT) {
    const cols = (await db.query(`SHOW COLUMNS FROM ${auditT}`)).map(c=>c.Field);
    console.log('cols:', cols.join(', '));
    const rows = await db.query(
      `SELECT * FROM ${auditT} WHERE action LIKE '%LOGIN%' OR action LIKE '%login%' ORDER BY id DESC LIMIT 15`);
    for (const r of rows) {
      const actor = r.actor_id||r.user_id;
      let who='';
      if (actor){ const [u]=await db.query('SELECT full_name,role,phone,tenant_id FROM users WHERE id=?',[actor]); who=u?`${u.full_name} (${u.role}, t${u.tenant_id}, ${u.phone})`:`id ${actor}`; }
      console.log(`${r.created_at||r.timestamp||''} | ${r.action} | ${who}`);
    }
  }
  process.exit(0);
})().catch(e=>{console.error(e.message);process.exit(1);});
