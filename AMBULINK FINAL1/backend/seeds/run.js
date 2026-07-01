/**
 * AMBULINK — Seed runner  (npm run seed)
 *
 * Applies seeds/0NN_*.sql in numeric order into the `ambulink` database.
 * Safe to re-run: duplicate-entry errors are skipped.
 *
 * Test accounts created (all password: "Password123!"):
 *   super_admin     +256700000001
 *   hospital_admin  +256771000001    hospital_sysadmin +256771000002
 *   fleet_manager   +256771000003
 *   driver          +256771000010 / +256771000011 / +256771000012
 *   client          +256771000020 / +256771000021 / +256771000022
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const {
  DB_HOST = 'localhost',
  DB_PORT = '3306',
  DB_NAME = 'ambulink',
  DB_ROOT_USER = 'root',
  DB_ROOT_PASSWORD = '',
} = process.env;

(async () => {
  let conn;
  try {
    conn = await mysql.createConnection({
      host: DB_HOST,
      port: Number(DB_PORT),
      user: DB_ROOT_USER,
      password: DB_ROOT_PASSWORD,
      database: DB_NAME,
      multipleStatements: true,
    });

    const files = fs.readdirSync(__dirname)
      .filter((f) => /^\d+.*\.sql$/.test(f))
      .sort();

    if (!files.length) throw new Error('No seed .sql files found in seeds/');

    for (const f of files) {
      const sql = fs.readFileSync(path.join(__dirname, f), 'utf8');
      try {
        await conn.query(sql);
        console.log(`  ✓ seeded ${f}`);
      } catch (e) {
        if (/Duplicate entry/i.test(e.message)) console.log(`  • skipped ${f} (already seeded)`);
        else throw e;
      }
    }

    console.log('\n✅ Seeding complete. Test login password: Password123!');
    await conn.end();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Seeding failed:', err.message);
    if (err.code === 'ECONNREFUSED') {
      console.error('   → MySQL is not reachable. Start MySQL and retry.');
    } else if (err.code === 'ER_BAD_DB_ERROR') {
      console.error('   → Database "ambulink" does not exist. Run: npm run migrate  first.');
    }
    if (conn) await conn.end().catch(() => {});
    process.exit(1);
  }
})();
