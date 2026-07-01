const AfricasTalking = require('africastalking');
const config = require('../../config/env');
const db = require('../../config/database');
const phoneFormatter = require('../../utils/phoneFormatter');
const logger = require('../../config/logger');

const at = AfricasTalking({
  apiKey: config.africastalking.apiKey,
  username: config.africastalking.username,
});

const sms = at.SMS;

const sendSMS = async (phone, message) => {
  try {
    const formattedPhone = phoneFormatter.formatPhone(phone);

    const sendWithTimeout = (ms) => {
      const smsPromise = sms.send({ to: [formattedPhone], message });
      // Suppress unhandled rejection if timeout wins the race
      smsPromise.catch(() => {});
      return Promise.race([
        smsPromise,
        new Promise((_, reject) => setTimeout(() => reject(new Error('SMS send timeout')), ms)),
      ]);
    };
    const result = await sendWithTimeout(8000);

    const [user] = await db.query('SELECT id FROM users WHERE phone = ?', [formattedPhone]);
    const userId = user?.id || null;

    if (userId) {
      await db.query(
        `INSERT INTO push_notification_logs
        (recipient_id, channel, notification_type, payload, status, sent_at)
        VALUES (?, 'sms', 'sms', ?, 'sent', NOW())`,
        [userId, JSON.stringify({ phone: formattedPhone, message })]
      );
    }

    logger.info('SMS sent', { phone: formattedPhone, messageId: result.SMSMessageData?.Recipients?.[0]?.messageId });
    return { success: true, messageId: result.SMSMessageData?.Recipients?.[0]?.messageId };
  } catch (error) {
    logger.error('SMS send error:', error.message);

    throw error;
  }
};

module.exports = {
  sendSMS,
};
