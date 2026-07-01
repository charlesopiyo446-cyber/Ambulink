const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const redis = require('../config/redis');

const isDev = process.env.NODE_ENV === 'development' || !process.env.NODE_ENV;

const createLimiter = (options) => {
  if (isDev) {
    return (req, res, next) => next();
  }
  return rateLimit({
    store: new RedisStore({
      sendCommand: (...args) => redis.client.call(...args),
      prefix: 'ambulink:ratelimit:',
    }),
    ...options,
    standardHeaders: true,
    legacyHeaders: false,
  });
};

const publicLimiter = createLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 100,
  message: 'Too many requests from this IP',
});

const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 5,
  message: 'Too many authentication attempts',
  skipSuccessfulRequests: true,
});

const authenticatedLimiter = createLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 500,
  message: 'Too many requests',
  keyGenerator: (req) => req.user?.id || req.ip,
});

const sosLimiter = createLimiter({
  windowMs: 5 * 60 * 1000, // 5 minutes
  max: 3,
  message: 'SOS rate limit exceeded',
  keyGenerator: (req) => `sos:${req.user?.id}`,
});

const locationLimiter = createLimiter({
  windowMs: 60 * 1000, // 1 minute
  max: 1000,
  message: 'Location update rate limit exceeded',
  keyGenerator: (req) => `location:${req.user?.id}`,
});

module.exports = {
  publicLimiter,
  authLimiter,
  authenticatedLimiter,
  sosLimiter,
  locationLimiter,
};
