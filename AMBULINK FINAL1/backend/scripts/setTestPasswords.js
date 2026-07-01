/**
 * One-time script: set role-appropriate default passwords for test accounts.
 * Run with: node scripts/setTestPasswords.js
 */

'use strict';

require('dotenv').config();
const bcrypt = require('bcrypt');
const mysql = require('mysql2/promise');

const BCRYPT_COST = 12;

const TEST_ACCOUNTS = [
  { phone: '+256700000001', password: 'SuperAdmin@2024', label: 'super_admin' },
  { phone: '+256771000001', password: 'Admin@2024',      label: 'hospital_admin' },
  { phone: '+256771000002', password: 'Sysadmin@2024',   label: 'hospital_sysadmin' },
  { phone: '+256771000003', password: 'Fleet@2024',      label: 'fleet_manager' },
  { phone: '+256771000010', password: 'Driver@2024',     label: 'driver' },
  { phone: '0712345678',    password: 'Client@2024',     label: 'client' },
];

(async () => {
  const pool = await mysql.createPool({
    host:     process.env.DB_HOST,
    port:     parseInt(process.env.DB_PORT || '3306'),
    user:     process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
  });

  console.log('Setting default passwords for test accounts...\n');

  for (const account of TEST_ACCOUNTS) {
    const hash = await bcrypt.hash(account.password, BCRYPT_COST);
    const [result] = await pool.query(
      'UPDATE users SET password_hash = ? WHERE phone = ?',
      [hash, account.phone]
    );
    if (result.affectedRows > 0) {
      console.log(`  [OK]  ${account.label.padEnd(20)} ${account.phone}`);
    } else {
      console.log(`  [--]  ${account.label.padEnd(20)} ${account.phone}  (not found — skipped)`);
    }
  }

  await pool.end();
  console.log('\nDone.');
})();
