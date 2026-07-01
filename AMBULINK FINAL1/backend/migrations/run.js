/**
 * AMBULINK — Migration runner  (npm run migrate)
 *
 * Applies the consolidated schema (database/ambulink_complete_schema.sql) which
 * creates the `ambulink` database and all tables, then applies any incremental
 * ALTER migrations under src/migrations/, and finally ensures the application DB
 * user exists with the right grants.
 *
 * Connects with a BOOTSTRAP admin account (root by default) because creating the
 * database + app user requires elevated privileges. Override via env if needed:
 *   DB_ROOT_USER (default "root")   DB_ROOT_PASSWORD (default "")
 *
 * The app user it creates/uses comes from DB_USER / DB_PASSWORD in backend/.env.
 */

const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const {
  DB_HOST = 'localhost',
  DB_PORT = '3306',
  DB_NAME = 'ambulink',
  DB_USER = 'ambulink_user',
  DB_PASSWORD = '',
  DB_ROOT_USER = 'root',
  DB_ROOT_PASSWORD = '',
} = process.env;

const SCHEMA_FILE = path.join(__dirname, '..', 'database', 'ambulink_complete_schema.sql');
const EXTRA_MIGRATION_DIRS = [path.join(__dirname, '..', 'src', 'migrations')];

const isIgnorable = (msg) =>
  /Duplicate column|already exists|Duplicate key name|check that column\/key exists/i.test(msg);

(async () => {
  let conn;
  try {
    console.log(`→ Connecting to MySQL ${DB_HOST}:${DB_PORT} as ${DB_ROOT_USER} (bootstrap)...`);
    conn = await mysql.createConnection({
      host: DB_HOST,
      port: Number(DB_PORT),
      user: DB_ROOT_USER,
      password: DB_ROOT_PASSWORD,
      multipleStatements: true,
    });

    // 1. Consolidated schema (creates DB + USE ambulink + all tables) — applied ONLY on a
    //    FRESH database. On an already-initialised DB it is SKIPPED: the consolidated schema
    //    isn't fully re-runnable (its CREATE INDEX statements are not IF-NOT-EXISTS, so
    //    re-applying throws "Duplicate key name") and the tables already exist. This keeps
    //    `npm run migrate` idempotent so it can run on EVERY startup. Schema CHANGES go
    //    through the incremental src/migrations below, never by re-running the base schema.
    if (!fs.existsSync(SCHEMA_FILE)) {
      throw new Error(`Schema file not found: ${SCHEMA_FILE}`);
    }
    const [dbExists] = await conn.query('SHOW DATABASES LIKE ?', [DB_NAME]);
    let coreTableExists = false;
    if (dbExists.length) {
      const [t] = await conn.query(`SHOW TABLES FROM \`${DB_NAME}\` LIKE 'dispatch_requests'`);
      coreTableExists = t.length > 0;
    }
    if (coreTableExists) {
      console.log('→ Database already initialised — skipping base schema (incremental migrations only).');
    } else {
      console.log('→ Fresh database — applying database/ambulink_complete_schema.sql ...');
      await conn.query(fs.readFileSync(SCHEMA_FILE, 'utf8'));
      console.log('  ✓ database + tables created');
    }

    // 2. Incremental ALTER migrations (idempotent — ignore "already applied" errors)
    for (const dir of EXTRA_MIGRATION_DIRS) {
      if (!fs.existsSync(dir)) continue;
      const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
      for (const f of files) {
        const sql = fs.readFileSync(path.join(dir, f), 'utf8');
        try {
          await conn.query(`USE \`${DB_NAME}\`;\n${sql}`);
          console.log(`  ✓ applied ${f}`);
        } catch (e) {
          if (isIgnorable(e.message)) console.log(`  • skipped ${f} (already applied)`);
          else throw e;
        }
      }
    }

    // 3. Ensure the application DB user + grants — NON-FATAL. On an already-set-up machine
    //    the app user + grants already exist, so a failure here (e.g. a corrupt mysql.* index
    //    on the host, or root lacking GRANT) must NOT abort an otherwise-successful migration.
    //    On a genuinely fresh DB this normally succeeds; if it can't, the warning tells the
    //    operator to create the user manually.
    try {
      console.log(`→ Ensuring app user '${DB_USER}'@'localhost' ...`);
      const pw = conn.escape(DB_PASSWORD); // safely quoted
      await conn.query(`CREATE USER IF NOT EXISTS '${DB_USER}'@'localhost' IDENTIFIED BY ${pw}`);
      // Keep password in sync if the user already existed
      try { await conn.query(`ALTER USER '${DB_USER}'@'localhost' IDENTIFIED BY ${pw}`); } catch (_) {}
      await conn.query(`GRANT ALL PRIVILEGES ON \`${DB_NAME}\`.* TO '${DB_USER}'@'localhost'`);
      await conn.query('FLUSH PRIVILEGES');
      console.log('  ✓ app user ready');
    } catch (e) {
      console.warn(`  ⚠ Could not ensure app user/grants: ${e.message}`);
      console.warn(`    If '${DB_USER}' does not already exist, create it manually with ALL PRIVILEGES on \`${DB_NAME}\`.`);
    }

    console.log('\n✅ Migration complete. Next: npm run seed');
    await conn.end();
    process.exit(0);
  } catch (err) {
    console.error('\n❌ Migration failed:', err.message);
    if (err.code === 'ECONNREFUSED') {
      console.error('   → MySQL is not reachable. Start MySQL (XAMPP Control Panel → Start MySQL) and retry.');
    } else if (err.code === 'ER_ACCESS_DENIED_ERROR') {
      console.error('   → Bootstrap login failed. Set DB_ROOT_USER / DB_ROOT_PASSWORD for your MySQL root account.');
    }
    if (conn) await conn.end().catch(() => {});
    process.exit(1);
  }
})();
