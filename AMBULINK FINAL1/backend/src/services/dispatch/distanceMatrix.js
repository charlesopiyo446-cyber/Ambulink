const axios = require('axios');
const config = require('../../config/env');
const logger = require('../../config/logger');

// Try the newer Routes API first; fall back to legacy Distance Matrix.
// Both require the same API key but different GCP API enablement.
// Returns array of { destinationIndex, distance_m, duration_s, status }
// or null if both fail (dispatch engine falls back to haversine ranking).

const getDistancesViaRoutesAPI = async (origin, destinations, apiKey) => {
  const origins = [{ waypoint: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } } }];
  const dests   = destinations.map(d => ({ waypoint: { location: { latLng: { latitude: d.lat, longitude: d.lng } } } }));

  const response = await axios.post(
    'https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix',
    { origins, destinations: dests, travelMode: 'DRIVE', routingPreference: 'TRAFFIC_AWARE' },
    {
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask': 'originIndex,destinationIndex,duration,distanceMeters,status',
      },
      timeout: 5000,
    }
  );

  // Routes API returns an array of elements (one per origin-destination pair).
  // Note: per-element `status` is a google.rpc.Status OBJECT — an empty object
  // (or one with code 0 / absent) means OK; it is NOT the string 'OK'. proto3
  // also omits originIndex/destinationIndex when they are 0, so default to 0.
  // `duration` arrives as a string like "805s".
  const rows = Array.isArray(response.data) ? response.data : [];
  const results = destinations.map((_, i) => {
    const el = rows.find(r => (r.destinationIndex || 0) === i);
    const statusOk = el && (el.status == null || el.status.code == null || el.status.code === 0);
    if (!el || !statusOk || el.distanceMeters == null) {
      return { destinationIndex: i, distance_m: null, duration_s: null, status: el?.status?.code ? 'ERROR' : 'UNKNOWN' };
    }
    const secs = parseInt(String(el.duration ?? '0').replace('s', ''), 10) || 0;
    return { destinationIndex: i, distance_m: el.distanceMeters, duration_s: secs, status: 'OK' };
  });
  return results;
};

const getDistancesViaLegacyAPI = async (origin, destinations, apiKey) => {
  const originsStr      = `${origin.lat},${origin.lng}`;
  const destinationsStr = destinations.map(d => `${d.lat},${d.lng}`).join('|');

  const response = await axios.get('https://maps.googleapis.com/maps/api/distancematrix/json', {
    params: { origins: originsStr, destinations: destinationsStr, mode: 'driving', departure_time: 'now', key: apiKey },
    timeout: 5000,
  });

  if (response.data.status !== 'OK') {
    throw new Error(`Distance Matrix status: ${response.data.status}`);
  }

  return response.data.rows[0].elements.map((element, index) => ({
    destinationIndex: index,
    distance_m: element.status === 'OK' ? element.distance.value : null,
    duration_s: element.status === 'OK' ? element.duration.value : null,
    status: element.status,
  }));
};

const getDistances = async (origin, destinations) => {
  const apiKey = config.googleMaps.apiKey;

  // 1. Try Routes API (newer)
  try {
    const results = await getDistancesViaRoutesAPI(origin, destinations, apiKey);
    // Only accept it if at least one destination resolved — otherwise fall through
    // to the legacy API rather than returning all-null road distances.
    if (results.some(r => r.status === 'OK')) {
      logger.info('Distance Matrix: Routes API success');
      return results;
    }
    logger.warn('Routes API returned no usable rows, trying legacy Distance Matrix');
  } catch (e) {
    logger.warn('Routes API unavailable, trying legacy Distance Matrix:', e.message);
  }

  // 2. Fall back to legacy Distance Matrix API
  try {
    const results = await getDistancesViaLegacyAPI(origin, destinations, apiKey);
    logger.info('Distance Matrix: legacy API success');
    return results;
  } catch (e) {
    logger.warn('Legacy Distance Matrix also unavailable — falling back to haversine ranking:', e.message);
    return null;
  }
};

module.exports = { getDistances };
