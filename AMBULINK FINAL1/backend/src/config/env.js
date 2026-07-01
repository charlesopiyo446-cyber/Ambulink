const dotenv = require('dotenv');
const Joi = require('joi');

dotenv.config();

const envSchema = Joi.object({
  NODE_ENV: Joi.string().valid('development', 'staging', 'production').default('development'),
  PORT: Joi.number().integer().min(1024).max(65535).default(3000),
  
  DB_HOST: Joi.string().required(),
  DB_PORT: Joi.number().integer().default(3306),
  DB_USER: Joi.string().required(),
  DB_PASSWORD: Joi.string().required(),
  DB_NAME: Joi.string().required(),
  DB_POOL_MIN: Joi.number().integer().default(5),
  DB_POOL_MAX: Joi.number().integer().default(20),
  
  REDIS_HOST: Joi.string().required(),
  REDIS_PORT: Joi.number().integer().default(6379),
  REDIS_PASSWORD: Joi.string().allow('').default(''),
  REDIS_DB: Joi.number().integer().default(0),
  
  JWT_PRIVATE_KEY: Joi.string().required(),
  JWT_PUBLIC_KEY: Joi.string().required(),
  JWT_ACCESS_EXPIRY: Joi.string().default('15m'),
  JWT_REFRESH_EXPIRY: Joi.string().default('7d'),
  JWT_ISSUER: Joi.string().default('ambulink'),
  
  FIREBASE_SERVICE_ACCOUNT: Joi.string().required(),
  FIREBASE_DATABASE_URL: Joi.string().uri().required(),
  
  FCM_ENCRYPTION_KEY: Joi.string().length(64).required(),
  
  GOOGLE_MAPS_API_KEY: Joi.string().required(),
  
  AT_USERNAME: Joi.string().required(),
  AT_API_KEY: Joi.string().required(),
  
  MOMO_API_URL: Joi.string().uri().default('https://sandbox.momodeveloper.mtn.com'),
  MOMO_API_KEY: Joi.string().allow('').default(''),
  MOMO_SUBSCRIPTION_KEY: Joi.string().allow('').default(''),
  MOMO_ENVIRONMENT: Joi.string().valid('sandbox', 'mtnuganda').default('sandbox'),
  MOMO_HOSPITAL_ACCOUNT: Joi.string().allow('').default(''),

  BCRYPT_COST_FACTOR: Joi.number().integer().min(10).max(15).default(12),
  OTP_LENGTH: Joi.number().integer().default(6),
  OTP_EXPIRY_S: Joi.number().integer().default(600),

  // When false (default), public client self-registration is auto-verified and the
  // user can log in immediately (no SMS/OTP step) — appropriate when no real SMS
  // gateway is provisioned. Set true to require OTP verification before first login.
  REQUIRE_CLIENT_OTP: Joi.boolean().default(false),

  // Emergency approval gate (workflow (1)): when true, a tenant admin must APPROVE
  // AMBULANCE RELEASE before the driver is dispatched. When false, the legacy
  // simultaneous driver+admin notify behaviour is used (backward compatible).
  EMERGENCY_APPROVAL_GATE: Joi.boolean().default(true),
}).unknown();

const { error, value: env } = envSchema.validate(process.env);

if (error) {
  console.error('❌ Environment validation failed:', error.message);
  process.exit(1);
}

module.exports = Object.freeze({
  env: env.NODE_ENV,
  port: env.PORT,
  
  database: {
    host: env.DB_HOST,
    port: env.DB_PORT,
    user: env.DB_USER,
    password: env.DB_PASSWORD,
    database: env.DB_NAME,
    poolMin: env.DB_POOL_MIN,
    poolMax: env.DB_POOL_MAX,
  },
  
  redis: {
    host: env.REDIS_HOST,
    port: env.REDIS_PORT,
    password: env.REDIS_PASSWORD,
    db: env.REDIS_DB,
  },
  
  jwt: {
    privateKey: env.JWT_PRIVATE_KEY.replace(/\\n/g, '\n'),
    publicKey: env.JWT_PUBLIC_KEY.replace(/\\n/g, '\n'),
    accessExpiry: env.JWT_ACCESS_EXPIRY,
    refreshExpiry: env.JWT_REFRESH_EXPIRY,
    issuer: env.JWT_ISSUER,
  },
  
  firebase: {
    serviceAccount: env.FIREBASE_SERVICE_ACCOUNT,
    databaseURL: env.FIREBASE_DATABASE_URL,
  },
  
  encryption: {
    fcmKey: env.FCM_ENCRYPTION_KEY,
  },
  
  googleMaps: {
    apiKey: env.GOOGLE_MAPS_API_KEY,
  },
  
  africastalking: {
    username: env.AT_USERNAME,
    apiKey: env.AT_API_KEY,
  },

  momo: {
    apiUrl: env.MOMO_API_URL,
    apiKey: env.MOMO_API_KEY,
    subscriptionKey: env.MOMO_SUBSCRIPTION_KEY,
    environment: env.MOMO_ENVIRONMENT,
    hospitalAccount: env.MOMO_HOSPITAL_ACCOUNT,
  },
  
  security: {
    bcryptCost: env.BCRYPT_COST_FACTOR,
    otpLength: env.OTP_LENGTH,
    otpExpiry: env.OTP_EXPIRY_S,
  },

  auth: {
    requireClientOtp: env.REQUIRE_CLIENT_OTP,
  },

  features: {
    emergencyApprovalGate: env.EMERGENCY_APPROVAL_GATE,
  },
});
