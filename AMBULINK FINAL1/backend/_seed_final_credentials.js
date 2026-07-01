// Seeds 4 tenants (real Ugandan referral hospitals), each with 2 admins + 4 drivers
// + 5 ambulances (Ugandan plate format), plus 10 national clients.
// Idempotent: matches existing rows by unique key (tenant name+district / phone / plate).
const bcrypt = require('bcrypt');
const db = require('./src/config/database');

const PASSWORD = 'Ambulink@2026';

// ---- 4 tenants (real Ugandan regional/national referral hospitals) ----
const TENANTS = [
  { key:'T1', name:'Mulago National Referral Hospital', district:'Kampala', region:'Central Uganda',
    lat:0.3389, lng:32.5765, phone:'+256414541884', email:'info@mulago.go.ug', dpo:'dpo@mulago.go.ug' },
  { key:'T2', name:'Mbarara Regional Referral Hospital', district:'Mbarara', region:'Western Uganda',
    lat:-0.6075, lng:30.6480, phone:'+256485420780', email:'info@mbararahospital.go.ug', dpo:'dpo@mbararahospital.go.ug' },
  { key:'T3', name:'Jinja Regional Referral Hospital', district:'Jinja', region:'Eastern Uganda',
    lat:0.4395, lng:33.2030, phone:'+256434120046', email:'info@jinjahospital.go.ug', dpo:'dpo@jinjahospital.go.ug' },
  { key:'T4', name:'Fort Portal Regional Referral Hospital', district:'Kabarole', region:'Western Uganda',
    lat:0.6710, lng:30.2750, phone:'+256483422033', email:'info@fortportalhospital.go.ug', dpo:'dpo@fortportalhospital.go.ug' },
];

// ---- staff per tenant: 2 admins + 4 drivers (real Ugandan names) ----
// phone scheme: +25677 0 <t> <slot>  (admins 01-02, drivers 11-14)
const STAFF = {
  T1: {
    admins: [
      { name:'Daniel Mukasa',     phone:'+256770010001' },
      { name:'Sarah Nakato',      phone:'+256770010002' },
    ],
    drivers: [
      { name:'James Okello',      phone:'+256770010011' },
      { name:'Peter Ssemwanga',   phone:'+256770010012' },
      { name:'Moses Kato',        phone:'+256770010013' },
      { name:'Grace Namutebi',    phone:'+256770010014' },
    ],
  },
  T2: {
    admins: [
      { name:'Robert Tumusiime',  phone:'+256770020001' },
      { name:'Patience Atuhaire', phone:'+256770020002' },
    ],
    drivers: [
      { name:'Brian Mugisha',     phone:'+256770020011' },
      { name:'Allan Niwagaba',    phone:'+256770020012' },
      { name:'Innocent Akampurira',phone:'+256770020013' },
      { name:'Doreen Ainembabazi',phone:'+256770020014' },
    ],
  },
  T3: {
    admins: [
      { name:'Stephen Wanyama',   phone:'+256770030001' },
      { name:'Esther Nabwire',    phone:'+256770030002' },
    ],
    drivers: [
      { name:'David Masaba',      phone:'+256770030011' },
      { name:'Henry Wabwire',     phone:'+256770030012' },
      { name:'Joseph Mukose',     phone:'+256770030013' },
      { name:'Florence Namukose', phone:'+256770030014' },
    ],
  },
  T4: {
    admins: [
      { name:'Richard Kabagambe', phone:'+256770040001' },
      { name:'Joan Kobusingye',   phone:'+256770040002' },
    ],
    drivers: [
      { name:'Edward Byaruhanga', phone:'+256770040011' },
      { name:'Solomon Asiimwe',   phone:'+256770040012' },
      { name:'Vincent Kwizera',   phone:'+256770040013' },
      { name:'Mercy Kemigisha',   phone:'+256770040014' },
    ],
  },
};

// ---- 5 ambulances per tenant: Ugandan plate format "U?? ### ?" ----
const AMBULANCES = {
  T1: [
    { plate:'UBJ 482K', model:'Toyota HiAce', type:'BLS', cap:2 },
    { plate:'UBH 117D', model:'Toyota Land Cruiser', type:'ALS', cap:2 },
    { plate:'UAR 905G', model:'Nissan Urvan', type:'BLS', cap:1 },
    { plate:'UBG 354M', model:'Mercedes Sprinter', type:'ALS', cap:3 },
    { plate:'UAP 760T', model:'Toyota HiAce', type:'BLS', cap:2 },
  ],
  T2: [
    { plate:'UBK 223F', model:'Toyota HiAce', type:'BLS', cap:2 },
    { plate:'UAS 648H', model:'Ford Transit', type:'ALS', cap:2 },
    { plate:'UBL 091P', model:'Toyota Land Cruiser', type:'ALS', cap:2 },
    { plate:'UAT 517B', model:'Nissan Urvan', type:'BLS', cap:1 },
    { plate:'UBM 836R', model:'Mercedes Sprinter', type:'ALS', cap:3 },
  ],
  T3: [
    { plate:'UBN 472C', model:'Toyota HiAce', type:'BLS', cap:2 },
    { plate:'UAU 159J', model:'Ford Transit', type:'ALS', cap:2 },
    { plate:'UBP 603L', model:'Toyota Land Cruiser', type:'ALS', cap:2 },
    { plate:'UAV 728N', model:'Nissan Urvan', type:'BLS', cap:1 },
    { plate:'UBQ 340S', model:'Toyota HiAce', type:'BLS', cap:2 },
  ],
  T4: [
    { plate:'UBR 815E', model:'Toyota HiAce', type:'BLS', cap:2 },
    { plate:'UAW 264K', model:'Ford Transit', type:'ALS', cap:2 },
    { plate:'UBS 957V', model:'Toyota Land Cruiser', type:'ALS', cap:2 },
    { plate:'UAX 130Q', model:'Nissan Urvan', type:'BLS', cap:1 },
    { plate:'UBT 689W', model:'Mercedes Sprinter', type:'ALS', cap:3 },
  ],
};

// ---- 10 national clients (real Ugandan names) ----
const CLIENTS = [
  { name:'John Okot',        phone:'+256770090001' },
  { name:'Mary Akello',      phone:'+256770090002' },
  { name:'Samuel Ruyonga',   phone:'+256770090003' },
  { name:'Brenda Nakimuli',  phone:'+256770090004' },
  { name:'Patrick Ojok',     phone:'+256770090005' },
  { name:'Catherine Auma',   phone:'+256770090006' },
  { name:'Emmanuel Opio',    phone:'+256770090007' },
  { name:'Rebecca Nansubuga',phone:'+256770090008' },
  { name:'Charles Kiprotich',phone:'+256770090009' },
  { name:'Diana Atim',       phone:'+256770090010' },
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
  const result = { password: PASSWORD, tenants: [], clients: [] };

  for (const t of TENANTS) {
    // upsert tenant by unique (name, district)
    const [exT] = await db.query('SELECT id FROM tenants WHERE name=? AND district=? LIMIT 1', [t.name, t.district]);
    let tenantId;
    if (exT) {
      tenantId = exT.id;
      await db.query(
        `UPDATE tenants SET type='hospital',region=?,contact_phone=?,contact_email=?,dpo_email=?,
         hospital_lat=?,hospital_lng=?,services=?,is_receiving_hospital=1,is_active=1 WHERE id=?`,
        [t.region, t.phone, t.email, t.dpo, t.lat, t.lng, 'Emergency, ICU, Surgery, Maternity, Trauma', tenantId]);
    } else {
      const r = await db.query(
        `INSERT INTO tenants (name,type,district,region,contact_phone,contact_email,dpo_email,
         hospital_lat,hospital_lng,services,is_receiving_hospital,is_active,created_at,updated_at)
         VALUES (?,?,?,?,?,?,?,?,?,?,1,1,NOW(),NOW())`,
        [t.name, 'hospital', t.district, t.region, t.phone, t.email, t.dpo, t.lat, t.lng,
         'Emergency, ICU, Surgery, Maternity, Trauma']);
      tenantId = r.insertId;
    }

    const tRec = { id: tenantId, name: t.name, district: t.district, admins: [], drivers: [], ambulances: [] };

    for (const a of STAFF[t.key].admins) {
      const u = await upsertUser(db, { tenant_id: tenantId, role: 'hospital_admin', full_name: a.name, phone: a.phone }, hash);
      tRec.admins.push({ ...a, id: u.id, role: 'hospital_admin', action: u.action });
    }
    const driverIds = [];
    for (const d of STAFF[t.key].drivers) {
      const u = await upsertUser(db, { tenant_id: tenantId, role: 'driver', full_name: d.name, phone: d.phone }, hash);
      tRec.drivers.push({ ...d, id: u.id, role: 'driver', action: u.action });
      driverIds.push(u.id);
    }

    // ambulances (place near hospital, fresh GPS, available)
    AMBULANCES[t.key].forEach(() => {});
    for (let i = 0; i < AMBULANCES[t.key].length; i++) {
      const amb = AMBULANCES[t.key][i];
      const lat = t.lat + (Math.random() - 0.5) * 0.02;
      const lng = t.lng + (Math.random() - 0.5) * 0.02;
      const [exA] = await db.query('SELECT id FROM ambulances WHERE plate_number=? LIMIT 1', [amb.plate]);
      let ambId;
      if (exA) {
        ambId = exA.id;
        await db.query(
          `UPDATE ambulances SET tenant_id=?,model=?,ambulance_type=?,capacity=?,status='available',is_active=1,
           fuel_level=85.00,insurance_expiry='2027-06-30',maintenance_due_date='2026-12-31',
           last_lat=?,last_lng=?,last_gps_at=NOW() WHERE id=?`,
          [tenantId, amb.model, amb.type, amb.cap, lat, lng, ambId]);
      } else {
        const r = await db.query(
          `INSERT INTO ambulances (tenant_id,plate_number,model,year,capacity,ambulance_type,fuel_level,
           insurance_expiry,maintenance_due_date,status,is_active,last_lat,last_lng,last_gps_at,created_at,updated_at)
           VALUES (?,?,?,?,?,?,85.00,'2027-06-30','2026-12-31','available',1,?,?,NOW(),NOW(),NOW())`,
          [tenantId, amb.plate, amb.model, 2022, amb.cap, amb.type, lat, lng]);
        ambId = r.insertId;
      }
      tRec.ambulances.push({ id: ambId, ...amb, lat: +lat.toFixed(5), lng: +lng.toFixed(5) });
    }

    result.tenants.push(tRec);
    console.log(`Tenant ${tenantId}: ${t.name} — ${tRec.admins.length} admins, ${tRec.drivers.length} drivers, ${tRec.ambulances.length} ambulances`);
  }

  for (const c of CLIENTS) {
    const u = await upsertUser(db, { tenant_id: null, role: 'client', full_name: c.name, phone: c.phone }, hash);
    result.clients.push({ ...c, id: u.id, action: u.action });
  }
  console.log(`Clients: ${result.clients.length}`);

  const fs = require('fs');
  fs.writeFileSync(__dirname + '/_seed_final_credentials.json', JSON.stringify(result, null, 2));
  console.log('\nWrote _seed_final_credentials.json');
  process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
