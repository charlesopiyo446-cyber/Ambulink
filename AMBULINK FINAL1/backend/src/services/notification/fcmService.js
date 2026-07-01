const firebase = require('../../config/firebase');
const db = require('../../config/database');
const encryptionService = require('../crypto/encryptionService');
const smsService = require('./smsService');
const notificationInbox = require('./notificationInboxService');
const logger = require('../../config/logger');

const ACTION_TYPE_MAP = {
  dispatch_request: 'emergency',
  admin_alert: 'emergency',
  scheduled_booking: 'booking',
  ambulance_accepted: 'emergency',
  request_cancelled: 'emergency',
  deployment_started: 'assignment',
  deployment_ended: 'assignment',
  booking_confirmed: 'booking',
  trip_completed: 'completion',
  payment_received: 'payment',
};

const saveInbox = async (userId, payload) => {
  try {
    const [user] = await db.query('SELECT role, tenant_id FROM users WHERE id = ?', [userId]);
    if (!user) return;
    const action = payload.data?.action;
    const notificationType = ACTION_TYPE_MAP[action] || 'system';
    const refId = payload.data?.requestId ? parseInt(payload.data.requestId) : null;
    await notificationInbox.createNotification({
      recipientId: userId,
      recipientRole: user.role,
      tenantId: user.tenant_id || null,
      title: payload.notification?.title || 'Notification',
      message: payload.notification?.body || '',
      notification_type: notificationType,
      referenceId: refId,
      referenceType: refId ? 'request' : null,
    });
  } catch (err) {
    logger.warn('Failed to save notification to inbox', { userId, err: err.message });
  }
};

// Per spec Section 4.12: emergencies must alarm audibly on both platforms.
// Criticality is derived from the action (or an explicit payload.critical flag)
// so dispatch alerts ride the loud emergency channel/sound while routine
// notifications use the default tone. The sound files (emergency.*) are bundled
// in the mobile apps; if absent the OS falls back to the default sound — so this
// is safe even before the assets ship.
const CRITICAL_ACTIONS = ['dispatch_request', 'admin_alert', 'admin_confirmed', 'scheduled_booking'];
const isCriticalPayload = (payload) =>
  payload.critical === true || payload.data?.critical === 'true' || CRITICAL_ACTIONS.includes(payload.data?.action);

const sendPushNotification = async (userId, payload) => {
  const isCritical = isCriticalPayload(payload);
  // Phone for the SMS fallback — smsService.sendSMS expects a PHONE NUMBER, not a
  // userId. Captured here so both the no-token and send-failure paths can use it.
  let userPhone = null;
  try {
    const [user] = await db.query(
      'SELECT fcm_token_encrypted, fcm_token_iv, phone FROM users WHERE id = ? AND is_active = 1',
      [userId]
    );
    userPhone = user?.phone || null;

    if (!user || !user.fcm_token_encrypted) {
      logger.warn('No FCM token for user', { userId });
      // No push possible — fall back to SMS for life-critical alerts.
      if (isCritical && userPhone) {
        await smsService.sendSMS(userPhone, payload.notification?.body || 'Emergency notification').catch(() => {});
      }
      return { success: false, reason: 'no_token' };
    }

    const token = encryptionService.decrypt(
      user.fcm_token_encrypted.toString('hex'),
      user.fcm_token_iv.toString('hex')
    );

    const androidSound = payload.sound || (isCritical ? 'emergency' : 'default');
    const iosSound = payload.sound ? `${payload.sound}.caf` : (isCritical ? 'emergency.caf' : 'default');
    // Emergencies ride the dedicated siren channel (created app-side with the
    // bundled ambulance siren). When the app is in the BACKGROUND/locked, the OS
    // auto-displays this notification on that channel and plays the siren. When the
    // app is in the FOREGROUND, the app shows its own full-screen Accept/Decline
    // alert and plays the siren in-app (react-native-sound) — FCM does not
    // auto-display in foreground, so there is no duplicate.
    const channelId = isCritical ? 'ambulink_emergency_v2' : 'ambulink_default';

    // Carry alerting hints to the app so its foreground/WebSocket handler can
    // pick the matching looping alarm (see mobile Section 4.12 implementation).
    const data = {
      ...(payload.data || {}),
      criticality: isCritical ? 'critical' : 'normal',
      sound: androidSound,
    };

    const message = {
      token,
      notification: payload.notification,
      data,
      android: {
        priority: 'high',
        ttl: 3600000,
        notification: {
          channelId,
          sound: androidSound,
          priority: 'high',
          visibility: isCritical ? 'public' : 'private',
        },
      },
      apns: {
        headers: { 'apns-priority': '10' },
        payload: {
          aps: {
            sound: iosSound,
            'interruption-level': isCritical ? 'time-sensitive' : 'active',
          },
        },
      },
    };

    const response = await firebase.messaging.send(message);

    await db.query(
      `INSERT INTO push_notification_logs 
      (recipient_id, channel, notification_type, payload, status, sent_at) 
      VALUES (?, 'fcm', ?, ?, 'sent', NOW())`,
      [userId, payload.notification?.title || 'notification', JSON.stringify(payload)]
    );

    logger.info('FCM sent', { userId, messageId: response });
    saveInbox(userId, payload);
    return { success: true, messageId: response };
  } catch (error) {
    logger.error('FCM send error:', error.message);

    await db.query(
      `INSERT INTO push_notification_logs 
      (recipient_id, channel, notification_type, payload, status, failure_reason, sent_at) 
      VALUES (?, 'fcm', ?, ?, 'failed', ?, NOW())`,
      [userId, payload.notification?.title || 'notification', JSON.stringify(payload), error.message]
    );

    // Fall back to SMS for life-critical alerts (sendSMS needs a PHONE, not a userId).
    if (isCritical) {
      let phone = userPhone;
      if (!phone) {
        try { const [u] = await db.query('SELECT phone FROM users WHERE id = ?', [userId]); phone = u?.phone || null; } catch (_) {}
      }
      if (phone) {
        await smsService.sendSMS(phone, payload.notification?.body || 'Emergency notification').catch(() => {});
      }
    }

    throw error;
  }
};

const sendMulticast = async (userIds, payload) => {
  const results = [];
  for (const userId of userIds) {
    try {
      const result = await sendPushNotification(userId, payload);
      results.push({ userId, ...result });
    } catch (error) {
      results.push({ userId, success: false, error: error.message });
    }
  }
  return results;
};

module.exports = {
  sendPushNotification,
  sendMulticast,
};
