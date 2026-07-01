const db = require('../config/database');
const redis = require('../config/redis');
const firebase = require('../config/firebase');
const { success } = require('../utils/responseFormatter');

const basicHealth = async (req, res) => {
  return res.json(success({
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  }, 'Service is healthy'));
};

const detailedHealth = async (req, res) => {
  const health = {
    status: 'ok',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    services: {},
  };

  try {
    await db.query('SELECT 1');
    health.services.mysql = { status: 'ok' };
  } catch (err) {
    health.services.mysql = { status: 'error', message: err.message };
    health.status = 'degraded';
  }

  try {
    await redis.client.ping();
    health.services.redis = { status: 'ok' };
  } catch (err) {
    health.services.redis = { status: 'error', message: err.message };
    health.status = 'degraded';
  }

  try {
    await firebase.database.ref('.info/connected').once('value');
    health.services.firebase = { status: 'ok' };
  } catch (err) {
    health.services.firebase = { status: 'error', message: err.message };
    health.status = 'degraded';
  }

  const statusCode = health.status === 'ok' ? 200 : 503;
  return res.status(statusCode).json(success(health, 'Health check completed'));
};

module.exports = {
  basicHealth,
  detailedHealth,
};
