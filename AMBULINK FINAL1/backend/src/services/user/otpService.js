const crypto = require('crypto');
const bcrypt = require('bcrypt');
const redis = require('../../config/redis');
const db = require('../../config/database');
const smsService = require('../notification/smsService');
const { REDIS_KEYS, REDIS_TTL, OTP_LENGTH } = require('../../config/constants');
const logger = require('../../config/logger');

const generateOTP = async (phone) => {
  try {
    const otp = crypto.randomInt(100000, 999999).toString();
    
    const hash = await bcrypt.hash(otp, 10);
    
    const key = `${REDIS_KEYS.OTP}${phone}`;
    await redis.set(key, hash, 'EX', REDIS_TTL.OTP);
    
    await db.query(
      'INSERT INTO otp_codes (phone, code_hash, expires_at) VALUES (?, ?, DATE_ADD(NOW(), INTERVAL 10 MINUTE))',
      [phone, hash]
    );
    
    try {
      await smsService.sendSMS(phone, `Your AMBULINK verification code is: ${otp}. Valid for 10 minutes.`);
    } catch (smsError) {
      // SMS delivery failed — log OTP for development/testing
      logger.warn('SMS delivery failed, OTP logged for dev use', { phone, otp });
    }

    logger.info('OTP generated', { phone });
    return { success: true, _devOtp: process.env.NODE_ENV !== 'production' ? otp : undefined };
  } catch (error) {
    logger.error('OTP generation error:', error.message);
    throw error;
  }
};

const verifyOTP = async (userId, otp) => {
  try {
    const [user] = await db.query('SELECT phone FROM users WHERE id = ?', [userId]);
    if (!user) {
      return { valid: false, reason: 'user_not_found' };
    }

    const phone = user.phone;
    const key = `${REDIS_KEYS.OTP}${phone}`;
    let hash = await redis.get(key);
    
    if (!hash) {
      const [record] = await db.query(
        'SELECT code_hash FROM otp_codes WHERE phone = ? AND expires_at > NOW() AND verified = 0 ORDER BY created_at DESC LIMIT 1',
        [phone]
      );

      if (!record) {
        return { valid: false, reason: 'expired_or_not_found' };
      }

      hash = record.code_hash;
    }
    
    const isValid = await bcrypt.compare(otp, hash);
    
    if (isValid) {
      await redis.del(key);
      await db.query(
        'UPDATE otp_codes SET verified = 1 WHERE phone = ? AND code_hash = ?',
        [phone, hash]
      );
      
      await db.query('UPDATE users SET is_verified = 1 WHERE id = ?', [userId]);
      
      logger.info('OTP verified', { userId, phone });
      return { valid: true };
    }
    
    return { valid: false, reason: 'invalid_code' };
  } catch (error) {
    logger.error('OTP verification error:', error.message);
    throw error;
  }
};

module.exports = {
  generateOTP,
  verifyOTP,
};
