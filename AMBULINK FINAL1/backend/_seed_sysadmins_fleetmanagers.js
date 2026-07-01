// DATA-ONLY seed: adds 2 system admins (hospital_sysadmin) + 2 fleet managers
// (fleet_manager) to each of the 4 final demo tenants (216-219).
// Idempotent: matches existing rows by phone. No schema/code changes.
// Phone scheme (matches _seed_final_credentials.js): +25677 0 <t> <slot>
//   admins 01-02, sysadmins 03-04, fleet managers 05-06, drivers 11-14.
const bcrypt = require('bcrypt');
const db = require('./src/config/database');

const PASSWORD = 'Ambulink@2026';

const TENANTS = [
  { id: 216, name: 'Mulago National Referral Hospital', prefix: '+2567700100',
    sysadmins:     [{ name: 'Andrew Ssali',      slot: '03' }, { name: 'Ritah Nabukenya',   slot: '04' }],
    fleetManagers: [{ name: 'Geoffrey Lubega',   slot: '05' }, { name: 'Harriet Nalwoga',   slot: '06' }] },
  { id: 217, name: 'Mbarara Regional Referral Hospital', prefix: '+2567700200',
    sysadmins:     [{ name: 'Julius Ainebyona',  slot: '03' }, { name: 'Prudence Kyomuhendo', slot: '04' }],
    fleetManagers: [{ name: 'Denis Mwesigwa',    slot: '05' }, { name: 'Sylvia Tukamushaba', slot: '06' }] },
  { id: 218, name: 'Jinja Regional Referral Hospital', prefix: '+2567700300',
    sysadmins:     [{ name: 'Isaac Mukisa',      slot: '03' }, { name: 'Agnes Nangobi',      slot: '04' }],
    fleetManagers: [{ name: 'Geoffrey Isabirye', slot: '05' }, { name: 'Ruth Babirye',       slot: '06' }] },
  { id: 219, name: 'Fort Portal Regional Referral Hospital', prefix: '+2567700400',
    sysadmins:     [{ name: 'Benjamin Mugume',   slot: '03' }, { name: 'Lillian Kabahenda',  slot: '04' }],
    fleetManagers: [{ name: 'Wilson Businge',    slot: '05' }, { name: 'Annet Kunihira',     slot: '06' }] },
];

async function upsertUser(conn, { tenant_id, role, full_name, phone }, hash) {
  const [ex] = await conn.query('SELECT id FROM users WHERE phone=? LIMIT 1', [phone]);
  if (ex) {
    await conn.query(
      `UPDATE users SET tenant_id=?,role=?,full_name=?,password_hash=?,is_active=1,is_verified=1,
       privacy_consent=1,consent_at=NOW(),failed_login_count=0,locked_until=NULL WHERE id=?`,
      [tenant_id, role, full_name, hash, ex.id]);
    return { id: ex.id, action: 'updated' };
  }
  const r = await conn.query(
    `INSERT INTO users (tenant_id,role,full_name,phone,password_hash,is_active,is_verified,privacy_consent,consent_at,created_at,updated_at)
     VALUES (?,?,?,?,?,1,1,1,NOW(),NOW(),NOW())`,
    [tenant_id, role, full_name, phone, hash]);
  return { id: r.insertId, action: 'created' };
}

(async () => {
  const hash = await bcrypt.hash(PASSWORD, 10);
  const out = [];
  for (const t of TENANTS) {
    const rec = { id: t.id, name: t.name, sysadmins: [], fleetManagers: [] };
    for (const s of t.sysadmins) {
      const phone = t.prefix + s.slot;
      const u = await upsertUser(db, { tenant_id: t.id, role: 'hospital_sysadmin', full_name: s.name, phone }, hash);
      rec.sysadmins.push({ name: s.name, phone, id: u.id, action: u.action });
    }
    for (const f of t.fleetManagers) {
      const phone = t.prefix + f.slot;
      const u = await upsertUser(db, { tenant_id: t.id, role: 'fleet_manager', full_name: f.name, phone }, hash);
      rec.fleetManagers.push({ name: f.name, phone, id: u.id, action: u.action });
    }
    out.push(rec);
    console.log(`Tenant ${t.id}: ${t.name} — ${rec.sysadmins.length} sysadmins, ${rec.fleetManagers.length} fleet managers`);
    [...rec.sysadmins, ...rec.fleetManagers].forEach(x => console.log(`   ${x.action.padEnd(7)} #${x.id} ${x.phone}  ${x.name}`));
  }
  require('fs').writeFileSync(__dirname + '/_seed_sysadmins_fleetmanagers.json', JSON.stringify({ password: PASSWORD, tenants: out }, null, 2));
  console.log('\nWrote _seed_sysadmins_fleetmanagers.json');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
