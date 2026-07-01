const bcrypt = require('bcrypt');
const db = require('./src/config/database');
const PASSWORD = 'Ambulink@123';
const TENANTS = { 1: 'Gulu', 2: 'Lacor', 3: 'Lira' };
const ROLES = [
  ['hospital_sysadmin','Sysadmin'],['hospital_admin','Admin'],['dispatcher','Dispatcher'],
  ['report_analyst','Analyst'],['fleet_manager','Fleet Manager'],['driver','Driver'],
];
// clean 9-digit numbers: 70 <t> 0000 0<r>  => e.g. t1 r1 -> 701000001
const accounts = [{ tenant_id: null, role:'super_admin', name:'System Super Admin', phone:'+256701000000' }];
for (const t of [1,2,3]) ROLES.forEach(([role,label],i)=>{
  accounts.push({ tenant_id:t, role, name:`${TENANTS[t]} ${label}`, phone:`+25670${t}00000${i+1}` });
});
accounts.push({ tenant_id:1, role:'client', name:'Test Client One', phone:'+256701000901' });
accounts.push({ tenant_id:2, role:'client', name:'Test Client Two', phone:'+256701000902' });

// short phones created in the previous run, to remove
const STALE = ['+25670011001','+25670011002','+25670011003','+25670011004','+25670011005','+25670011006',
  '+25670012001','+25670012002','+25670012003','+25670012004','+25670012005','+25670012006',
  '+25670013001','+25670013002','+25670013003','+25670013004','+25670013005','+25670013006',
  '+256700100001','+256700100901','+256700100902'];

(async () => {
  await db.query(`DELETE FROM users WHERE phone IN (${STALE.map(()=>'?').join(',')})`, STALE);
  const hash = await bcrypt.hash(PASSWORD, 10);
  const out = [];
  for (const a of accounts) {
    const [ex] = await db.query('SELECT id FROM users WHERE phone=? LIMIT 1',[a.phone]);
    if (ex) {
      await db.query(`UPDATE users SET tenant_id=?,role=?,full_name=?,password_hash=?,is_active=1,is_verified=1,privacy_consent=1,failed_login_count=0,locked_until=NULL WHERE id=?`,[a.tenant_id,a.role,a.name,hash,ex.id]);
      out.push({ id:ex.id, ...a, action:'updated' });
    } else {
      const r = await db.query(`INSERT INTO users (tenant_id,role,full_name,phone,password_hash,is_active,is_verified,privacy_consent,consent_at,created_at,updated_at) VALUES (?,?,?,?,?,1,1,1,NOW(),NOW(),NOW())`,[a.tenant_id,a.role,a.name,a.phone,hash]);
      out.push({ id:r.insertId, ...a, action:'created' });
    }
  }
  console.log('\n=== CREDENTIALS (password for ALL: '+PASSWORD+') ===');
  console.table(out.map(o=>({tenant:o.tenant_id??'ALL',role:o.role,phone:o.phone,action:o.action})));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
