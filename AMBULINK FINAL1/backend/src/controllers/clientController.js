const clientSessionService = require('../services/client/clientSessionService');
const { success } = require('../utils/responseFormatter');
const db = require('../config/database');
const wsServer = require('../websocket/wsServer');

/** Called by mobile app on login/app-open to register client device session */
const startSession = async (req, res, next) => {
  try {
    const clientId = req.user.id;
    const { deviceId, deviceModel } = req.body;

    const sessionId = await clientSessionService.startSession({ clientId, deviceId, deviceModel });

    return res.status(201).json(success({ sessionId }, 'Session started'));
  } catch (err) {
    next(err);
  }
};

/** Called on logout to end session and stop GPS tracking */
const endSession = async (req, res, next) => {
  try {
    await clientSessionService.endSession(req.user.id);
    return res.json(success(null, 'Session ended'));
  } catch (err) {
    next(err);
  }
};

/** Mobile app sends GPS position every 60 s (idle) or 30 s (active request) */
const updateLocation = async (req, res, next) => {
  try {
    const clientId = req.user.id;
    const { lat, lng, accuracy_m, deviceId } = req.body;

    await clientSessionService.updateClientLocation({ clientId, lat, lng, accuracy_m, deviceId });

    // Push client position in real-time to all drivers/admins watching active assignments
    const activeAssignments = await db.query(
      `SELECT da.driver_id, da.tenant_id
       FROM dispatch_assignments da
       JOIN dispatch_requests dr ON da.request_id = dr.id
       WHERE dr.client_id = ?
         AND da.status IN ('notified','accepted','en_route','on_scene','on_board','transporting')
       LIMIT 5`,
      [clientId]
    );

    if (activeAssignments.length > 0) {
      const payload = { clientId, lat, lng, ts: Math.floor(Date.now() / 1000) };
      const notifiedTenants = new Set();
      for (const a of activeAssignments) {
        wsServer.pushToUser(a.driver_id, 'client_moved', payload);
        if (a.tenant_id && !notifiedTenants.has(a.tenant_id)) {
          wsServer.pushToTenant(a.tenant_id, 'client_moved', payload);
          notifiedTenants.add(a.tenant_id);
        }
      }
    }

    return res.json(success({ updated: true }, 'Location updated'));
  } catch (err) {
    next(err);
  }
};

/** Returns the last known GPS position for the authenticated client */
const getMyLocation = async (req, res, next) => {
  try {
    const location = await clientSessionService.getClientLocation(req.user.id);
    return res.json(success({ location }, 'Location retrieved'));
  } catch (err) {
    next(err);
  }
};

module.exports = { startSession, endSession, updateLocation, getMyLocation };
