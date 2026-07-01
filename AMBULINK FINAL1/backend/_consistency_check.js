const db = require('./src/config/database');
const data = require('./_seed_final_credentials.json');
(async () => {
  const tids = data.tenants.map(t=>t.id);
  const inT = `(${tids.map(()=>'?').join(',')})`;
  // 1. orphan: ambulance has a driver assigned but NO active deployment (would confuse fleet view)
  const orphanAmb = await db.query(
    `SELECT a.id,a.plate_number,a.current_driver_id FROM ambulances a
     LEFT JOIN deployments d ON d.ambulance_id=a.id AND d.status='active'
     WHERE a.tenant_id IN ${inT} AND a.current_driver_id IS NOT NULL AND d.id IS NULL`, tids);
  // 2. orphan: active deployment whose ambulance is not assigned back to it
  const orphanDep = await db.query(
    `SELECT d.id,d.ambulance_id,d.driver_id FROM deployments d
     JOIN ambulances a ON a.id=d.ambulance_id
     WHERE d.tenant_id IN ${inT} AND d.status='active' AND (a.current_driver_id<>d.driver_id OR a.current_driver_id IS NULL)`, tids);
  // 3. any ambulance stuck in en_route/transporting with no active request/assignment
  const stuck = await db.query(
    `SELECT id,plate_number,status FROM ambulances WHERE tenant_id IN ${inT} AND status IN ('en_route','transporting')`, tids);
  // 4. drivers with a dangling active deployment (would block them deploying)
  const drvPhones = data.tenants.flatMap(t=>t.drivers.map(d=>d.phone));
  const busyDrivers = await db.query(
    `SELECT u.full_name,u.phone FROM users u JOIN deployments d ON d.driver_id=u.id AND d.status='active'
     WHERE u.phone IN (${drvPhones.map(()=>'?').join(',')})`, drvPhones);

  console.log('Ambulances assigned-driver-but-no-active-deployment :', orphanAmb.length, orphanAmb.map(r=>r.plate_number).join(',')||'(none)');
  console.log('Active deployments not matching ambulance.driver     :', orphanDep.length||'(none)');
  console.log('Ambulances stuck en_route/transporting               :', stuck.length, stuck.map(r=>r.plate_number).join(',')||'(none)');
  console.log('Our drivers currently holding an active deployment    :', busyDrivers.length, busyDrivers.map(d=>d.full_name).join(',')||'(none)');
  const clean = orphanAmb.length===0 && orphanDep.length===0 && stuck.length===0 && busyDrivers.length===0;
  console.log('\n'+(clean?'✓ DATA CONSISTENT — fleet fully free, no dangling state':'✗ INCONSISTENCY FOUND'));
  process.exit(clean?0:1);
})().catch(e=>{console.error(e);process.exit(1);});
