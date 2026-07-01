const bcrypt = require('bcrypt');
const db = require('./src/config/database');
const PASSWORD = 'Ambulink@123';
const TNAME = {1:'Gulu',2:'Lacor',3:'Lira'};
const accounts = [];
// 5 extra drivers per tenant: +25671<T>00000<N>
for (const t of [1,2,3]) for (let n=1; n<=5; n++)
  accounts.push({ tenant_id:t, role:'driver', name:`${TNAME[t]} Driver ${n+1}`, phone:`+25671${t}00000${n}` });
// 10 tenant-agnostic clients (patients): +256720000001..010
for (let n=1; n<=10; n++)
  accounts.push({ tenant_id:null, role:'client', name:`Patient ${String(n).padStart(2,'0')}`, phone:`+2567200000${String(n).padStart(2,'0')}` });

(async()=>{
  const hash = await bcrypt.hash(PASSWORD,10);
  const out=[];
  for (const a of accounts) {
    const [ex] = await db.query('SELECT id FROM users WHERE phone=? LIMIT 1',[a.phone]);
    if (ex) { await db.query(`UPDATE users SET tenant_id=?,role=?,full_name=?,password_hash=?,is_active=1,is_verified=1,privacy_consent=1,failed_login_count=0,locked_until=NULL WHERE id=?`,[a.tenant_id,a.role,a.name,hash,ex.id]); out.push({...a,id:ex.id,action:'updated'}); }
    else { const r=await db.query(`INSERT INTO users (tenant_id,role,full_name,phone,password_hash,is_active,is_verified,privacy_consent,consent_at,created_at,updated_at) VALUES (?,?,?,?,?,1,1,1,NOW(),NOW(),NOW())`,[a.tenant_id,a.role,a.name,a.phone,hash]); out.push({...a,id:r.insertId,action:'created'}); }
  }
  console.log('\n=== ADDITIONAL CREDENTIALS (password: '+PASSWORD+') ===');
  console.table(out.map(o=>({tenant:o.tenant_id??'ANY',role:o.role,name:o.name,phone:o.phone,action:o.action})));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
