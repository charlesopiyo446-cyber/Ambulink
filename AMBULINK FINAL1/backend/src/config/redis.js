const Redis = require('ioredis');
const config = require('./env');
const logger = require('./logger');

const client = new Redis({
  host: config.redis.host,
  port: config.redis.port,
  password: config.redis.password || undefined,
  db: config.redis.db,
  retryStrategy: (times) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
  maxRetriesPerRequest: 3,
});

client.on('connect', () => {
  logger.info('✅ Redis connected');
});

client.on('ready', () => {
  logger.info('✅ Redis ready');
});

client.on('error', (err) => {
  logger.error('❌ Redis error:', err.message);
});

client.on('close', () => {
  logger.warn('⚠️  Redis connection closed');
});

const get = async (key) => {
  return await client.get(key);
};

const set = async (key, value, exOrOptions, ttl) => {
  if (exOrOptions === 'EX' && ttl) {
    return await client.setex(key, ttl, value);
  } else if (typeof exOrOptions === 'number') {
    return await client.setex(key, exOrOptions, value);
  }
  return await client.set(key, value);
};

const hset = async (key, field, value) => {
  return await client.hset(key, field, value);
};

const hgetall = async (key) => {
  return await client.hgetall(key);
};

const hmset = async (key, obj) => {
  return await client.hmset(key, obj);
};

const del = async (key) => {
  return await client.del(key);
};

const expire = async (key, seconds) => {
  return await client.expire(key, seconds);
};

const scan = async (cursor, pattern, count = 100) => {
  return await client.scan(cursor, 'MATCH', pattern, 'COUNT', count);
};

const healthCheck = async () => {
  try {
    await client.ping();
    return { status: 'healthy', timestamp: new Date() };
  } catch (error) {
    return { status: 'unhealthy', error: error.message, timestamp: new Date() };
  }
};

module.exports = {
  client,
  get,
  set,
  hset,
  hgetall,
  hmset,
  del,
  expire,
  scan,
  healthCheck,
};
