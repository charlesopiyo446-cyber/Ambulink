const axios = require('axios');
const config = require('../../config/env');
const logger = require('../../config/logger');

// Computes a driving route (encoded polyline + road distance + ETA) between two
// points using the Google Maps Routes API (v2:computeRoutes). This is the
// server-side counterpart that the mobile app calls instead of hitting Google
// directly — the mobile API key is application-restricted (Android cert/package)
// and therefore cannot be used for plain REST fetches, whereas the backend key
// has the Routes API enabled.
//
// Returns: { distance_m, duration_s, encodedPolyline } or null on failure.

const getRoute = async (origin, destination) => {
  const apiKey = config.googleMaps.apiKey;

  // 1. Routes API (computeRoutes) — preferred; returns an encoded polyline.
  try {
    const response = await axios.post(
      'https://routes.googleapis.com/directions/v2:computeRoutes',
      {
        origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
        destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
        travelMode: 'DRIVE',
        routingPreference: 'TRAFFIC_AWARE',
      },
      {
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': apiKey,
          'X-Goog-FieldMask': 'routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline',
        },
        timeout: 5000,
      }
    );

    const route = response.data?.routes?.[0];
    if (route && route.polyline?.encodedPolyline) {
      const secs = parseInt(String(route.duration ?? '0').replace('s', ''), 10) || 0;
      logger.info('Directions: Routes API success');
      return {
        distance_m: route.distanceMeters ?? null,
        duration_s: secs,
        encodedPolyline: route.polyline.encodedPolyline,
      };
    }
    logger.warn('Routes API returned no usable route, trying legacy Directions');
  } catch (e) {
    logger.warn('Routes API computeRoutes unavailable, trying legacy Directions:', e.message);
  }

  // 2. Legacy Directions API fallback (only if enabled on the project).
  try {
    const response = await axios.get('https://maps.googleapis.com/maps/api/directions/json', {
      params: {
        origin: `${origin.lat},${origin.lng}`,
        destination: `${destination.lat},${destination.lng}`,
        mode: 'driving',
        key: apiKey,
      },
      timeout: 5000,
    });
    const route = response.data?.routes?.[0];
    if (response.data.status === 'OK' && route) {
      const leg = route.legs?.[0];
      logger.info('Directions: legacy Directions API success');
      return {
        distance_m: leg?.distance?.value ?? null,
        duration_s: leg?.duration?.value ?? null,
        encodedPolyline: route.overview_polyline?.points ?? null,
      };
    }
    logger.warn(`Legacy Directions status: ${response.data.status}`);
  } catch (e) {
    logger.warn('Legacy Directions also unavailable:', e.message);
  }

  return null;
};

module.exports = { getRoute };
