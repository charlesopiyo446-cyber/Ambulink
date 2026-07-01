const db = require('./src/config/database');
const data = require('./_seed_final_credentials.json');
(async () => {
  const tenantIds = data.tenants.map(t => t.id);
  const plates = data.tenants.flatMap(t => t.ambulances.map(a => a.plate));
  // ambulance ids for our 4 tenants
  const ambs = await db.query(
    `SELECT id FROM ambulances WHERE plate_number IN (${plates.map(()=>'?').join(',')})`, plates);
  const ambIds = ambs.map(a => a.id);

  // 1. End any active deployment on these ambulances
  if (ambIds.length) {
    await db.query(
      `UPDATE deployments SET status='inactive', undeployed_at=NOW(),
       notes=TRIM(CONCAT(COALESCE(notes,''),' [reset to available]'))
       WHERE ambulance_id IN (${ambIds.map(()=>'?').join(',')}) AND status='active'`, ambIds);
  }
  // 2. Free the ambulances: no driver, status available, fresh GPS
  await db.query(
    `UPDATE ambulances SET current_driver_id=NULL, status='available', is_active=1,
     last_gps_at=NOW() WHERE plate_number IN (${plates.map(()=>'?').join(',')})`, plates);

  // verify
  const rows = await db.query(
    `SELECT a.tenant_id, COUNT(*) total,
       SUM(a.status='available' AND a.is_active=1) available,
       SUM(d.id IS NOT NULL) deployed
     FROM ambulances a
     LEFT JOIN deployments d ON d.ambulance_id=a.id AND d.status='active'
     WHERE a.tenant_id IN (${tenantIds.map(()=>'?').join(',')})
     GROUP BY a.tenant_id ORDER BY a.tenant_id`, tenantIds);
  console.log('Per-tenant fleet state (after reset):');
  console.table(rows.map(r=>({tenant:r.tenant_id, total:+r.total, available:+r.available, activeDeployments:+r.deployed})));
  process.exit(0);
})().catch(e=>{console.error(e);process.exit(1);});
