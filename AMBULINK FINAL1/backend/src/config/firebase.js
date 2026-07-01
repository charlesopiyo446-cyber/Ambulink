const admin = require('firebase-admin');
const config = require('./env');
const logger = require('./logger');

// Firebase is an OPTIONAL transport. Real-time maps run over WebSockets (spec
// Section 4.6); Firebase only provides the RTDB position mirror (fallback) and
// FCM background push. If the service account is missing/placeholder we must NOT
// crash the API — we disable Firebase and keep everything else running.

let firebaseApp = null;
let database = null;
let messaging = null;
let firebaseEnabled = false;

const initializeFirebase = () => {
  try {
    const serviceAccount = JSON.parse(
      Buffer.from(config.firebase.serviceAccount, 'base64').toString('utf-8')
    );

    // credential.cert() validates required fields (project_id, private_key,
    // client_email) and throws on a stub — caught below.
    firebaseApp = admin.initializeApp({
      credential: admin.credential.cert(serviceAccount),
      databaseURL: config.firebase.databaseURL,
    });

    database = admin.database();
    messaging = admin.messaging();
    firebaseEnabled = true;
    logger.info('✅ Firebase Admin SDK initialized');
  } catch (error) {
    firebaseEnabled = false;
    logger.warn(
      '⚠️  Firebase disabled — invalid/placeholder credentials. FCM push and the RTDB mirror are OFF; WebSocket realtime and the rest of the API run normally. Set a real FIREBASE_SERVICE_ACCOUNT to enable.',
      { error: error.message }
    );
  }
};

initializeFirebase();

const isEnabled = () => firebaseEnabled;

const updateAmbulancePosition = async (ambulanceId, data) => {
  if (!firebaseEnabled || !database) return;
  try {
    await database.ref(`/live/ambulances/${ambulanceId}`).update({
      ...data,
      updatedAt: Date.now(),
    });
  } catch (error) {
    logger.warn('Firebase ambulance update failed (non-critical):', error.message);
  }
};

const updateRequestStatus = async (requestId, data) => {
  if (!firebaseEnabled || !database) return;
  try {
    await database.ref(`/live/requests/${requestId}`).update({
      ...data,
      updatedAt: Date.now(),
    });
  } catch (error) {
    logger.warn('Firebase request update failed (non-critical):', error.message);
  }
};

const sendPushNotification = async (tokens, payload) => {
  if (!firebaseEnabled || !messaging) {
    return { successCount: 0, failureCount: 0, disabled: true };
  }
  try {
    const message = {
      tokens: Array.isArray(tokens) ? tokens : [tokens],
      ...payload,
    };
    return await messaging.sendEachForMulticast(message);
  } catch (error) {
    logger.error('FCM send error:', error.message);
    return { successCount: 0, failureCount: 0 };
  }
};

const healthCheck = async () => {
  if (!firebaseEnabled || !database) {
    return { status: 'disabled', timestamp: new Date() };
  }
  try {
    await database.ref('/.info/connected').once('value');
    return { status: 'healthy', timestamp: new Date() };
  } catch (error) {
    return { status: 'unhealthy', error: error.message, timestamp: new Date() };
  }
};

module.exports = {
  // Getters so callers always see the live handle (null while disabled)
  get database() { return database; },
  get messaging() { return messaging; },
  isEnabled,
  updateAmbulancePosition,
  updateRequestStatus,
  sendPushNotification,
  healthCheck,
};
