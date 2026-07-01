const mysql = require('mysql2/promise');
const config = require('./env');
const logger = require('./logger');

let primaryPool = null;
let replicaPool = null;

const createPool = (isReplica = false) => {
  return mysql.createPool({
    host: config.database.host,
    port: config.database.port,
    user: config.database.user,
    password: config.database.password,
    database: config.database.database,
    connectionLimit: isReplica ? 10 : config.database.poolMax,
    queueLimit: 0,
    enableKeepAlive: true,
    keepAliveInitialDelay: 0,
    waitForConnections: true,
    charset: 'utf8mb4',
  });
};

const initializePools = () => {
  primaryPool = createPool(false);
  replicaPool = createPool(true);
  logger.info('✅ Database pools initialized');
};

const query = async (sql, params = [], timeout = 30000) => {
  try {
    const [rows] = await primaryPool.query({ sql, timeout }, params);
    return rows;
  } catch (error) {
    logger.error('Database query error:', { sql, error: error.message });
    throw error;
  }
};

const readQuery = async (sql, params = [], timeout = 30000) => {
  try {
    const [rows] = await replicaPool.query({ sql, timeout }, params);
    return rows;
  } catch (error) {
    logger.error('Database read query error:', { sql, error: error.message });
    throw error;
  }
};

const transaction = async (callback) => {
  const connection = await primaryPool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await callback(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    logger.error('Transaction error:', error.message);
    throw error;
  } finally {
    connection.release();
  }
};

const healthCheck = async () => {
  try {
    await query('SELECT 1');
    return { status: 'healthy', timestamp: new Date() };
  } catch (error) {
    return { status: 'unhealthy', error: error.message, timestamp: new Date() };
  }
};

initializePools();

module.exports = {
  query,
  readQuery,
  transaction,
  healthCheck,
  primaryPool,
  replicaPool,
};
