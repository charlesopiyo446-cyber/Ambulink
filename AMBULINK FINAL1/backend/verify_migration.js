const mysql = require('mysql2/promise');
async function main() {
  const c = await mysql.createConnection({host:'localhost',port:3306,user:'ambulink_user',password:'Ambulink@2024',database:'ambulink'});
  const [r] = await c.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='ambulink' AND TABLE_NAME='users' AND COLUMN_NAME IN ('age','sex','location')");
  console.log('users migration cols:', r.map(x=>x.COLUMN_NAME).join(', ') || 'NONE — NOT APPLIED');
  const [r2] = await c.query("SELECT COLUMN_NAME FROM information_schema.COLUMNS WHERE TABLE_SCHEMA='ambulink' AND TABLE_NAME='dispatch_requests' AND COLUMN_NAME IN ('preferred_plate_number','agreed_amount_ugx')");
  console.log('dispatch_requests cols:', r2.map(x=>x.COLUMN_NAME).join(', ') || 'NONE — NOT APPLIED');
  await c.end();
}
main().catch(e=>console.error(e.message));
