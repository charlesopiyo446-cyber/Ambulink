const locationService = require('../services/location/locationService');
const directions = require('../services/dispatch/directions');
const { success } = require('../utils/responseFormatter');
const logger = require('../config/logger');
const wsServer = require('../websocket/wsServer');

const updateLocation = async (req, res, next) => {
  try {
    // Per spec Section 5.4: driver_state is used by dispatch engine for per-state staleness checks
    const { ambulanceId, lat, lng, accuracy_m, speed_kmh, heading, ts, driver_state } = req.body;
    const driverId = req.user.id;

    const result = await locationService.updateLocation({
      ambulanceId,
      driverId,
      lat,
      lng,
      accuracy_m,
      speed_kmh,
      heading,
      ts,
      driver_state,
    });

    // If the service rejected the ping (bad accuracy/speed/coords) do NOT broadcast
    // a position — that would put a ghost marker on the map that was never stored.
    // Reflect the outcome honestly so the driver app / logs can surface drops
    // instead of the previous silent "Location updated" 200.
    if (!result || result.success === false) {
      logger.warn('GPS update rejected', { ambulanceId, driverId, reason: result?.reason });
      return res.status(422).json({
        success: false,
        error: {
          code: 'GPS_REJECTED',
          message: `Location not stored: ${result?.reason || 'validation_failed'}`,
          reason: result?.reason || 'validation_failed',
        },
      });
    }

    // Single payload (includes status so map markers can be colour-coded).
    const payload = { ambulanceId, lat, lng, heading, speed_kmh, ts, status: result?.status };

    // 1. Push to the ambulance's tenant → hospital-admin + fleet-manager fleet maps
    const tenantId = req.user.tenantId;
    if (tenantId) {
      wsServer.pushToTenant(tenantId, 'ambulance_moved', payload);
    } else {
      wsServer.broadcast('ambulance_moved', payload);
    }

    // 2. Push to each client tracking this ambulance for their active request
    //    (clients are not tenant-scoped, so the tenant push above never reaches them)
    (result?.clientIds || []).forEach(clientId => {
      wsServer.pushToUser(clientId, 'ambulance_moved', payload);
    });

    return res.json(success({ updated: true }, 'Location updated'));
  } catch (err) {
    next(err);
  }
};

const getAmbulanceLocation = async (req, res, next) => {
  try {
    const { id } = req.params;

    const location = await locationService.getAmbulanceLocation(id);

    return res.json(success(location, 'Location retrieved'));
  } catch (err) {
    next(err);
  }
};

const getFleetLocations = async (req, res, next) => {
  try {
    const tenantId = req.user.tenantId;

    const locations = await locationService.getFleetLocations(tenantId);

    return res.json(success(locations, 'Fleet locations retrieved'));
  } catch (err) {
    next(err);
  }
};

const updateClientLocation = async (req, res, next) => {
  try {
    const { requestId, lat, lng, accuracy_m, ts } = req.body;
    const clientId = req.user.id;

    const { driverIds, tenantIds } = await locationService.updateClientLocation({
      clientId,
      requestId,
      lat,
      lng,
      accuracy_m,
      ts: ts || Math.floor(Date.now() / 1000),
    });

    const movePayload = { clientId, lat, lng, ts };

    // 1. Push to the assigned driver(s) — drives the client marker on the driver's nav map
    driverIds.forEach(driverId => {
      wsServer.pushToUser(driverId, 'client_moved', movePayload);
    });

    // 2. Push to the owning tenant(s) → hospital-admin + fleet-manager maps see the client
    (tenantIds || []).forEach(tenantId => {
      wsServer.pushToTenant(tenantId, 'client_moved', movePayload);
    });

    return res.json(success({ updated: true }, 'Client location updated'));
  } catch (err) {
    next(err);
  }
};

// Server-side directions proxy. The mobile/web clients call this instead of
// hitting Google directly so that the (Routes-API-enabled) backend key is used
// and never exposed. Returns encoded polyline + road distance + ETA.
const getDirections = async (req, res, next) => {
  try {
    const originLat = parseFloat(req.query.originLat);
    const originLng = parseFloat(req.query.originLng);
    const destLat = parseFloat(req.query.destLat);
    const destLng = parseFloat(req.query.destLng);

    if ([originLat, originLng, destLat, destLng].some(v => Number.isNaN(v))) {
      return res.status(400).json({
        success: false,
        error: { message: 'originLat, originLng, destLat and destLng are required', code: 'VALIDATION_ERROR' },
      });
    }

    const route = await directions.getRoute(
      { lat: originLat, lng: originLng },
      { lat: destLat, lng: destLng }
    );

    if (!route) {
      return res.status(502).json({
        success: false,
        error: { message: 'Directions service unavailable', code: 'DIRECTIONS_UNAVAILABLE' },
      });
    }

    return res.json(success({
      encodedPolyline: route.encodedPolyline,
      distanceMeters: route.distance_m,
      distanceKm: route.distance_m != null ? Math.round((route.distance_m / 1000) * 100) / 100 : null,
      durationSeconds: route.duration_s,
      etaMinutes: route.duration_s != null ? Math.round(route.duration_s / 60) : null,
    }, 'Route computed'));
  } catch (err) {
    next(err);
  }
};

module.exports = {
  updateLocation,
  updateClientLocation,
  getAmbulanceLocation,
  getFleetLocations,
  getDirections,
};
