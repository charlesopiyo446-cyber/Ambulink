/**
 * Hospital (destination) service.
 *
 * Tenants are hospitals. For the transport phase the system needs to send the patient
 * to a RECEIVING hospital that can actually treat the emergency, as close as possible.
 * This maps the emergency type → required clinical services, then ranks receiving
 * hospitals by (can-treat, then distance) so it can recommend one automatically — while
 * the driver/client may still override with any hospital from the list or a map pin.
 */
const db = require('../../config/database');
const haversine = require('../dispatch/haversine');

// Emergency type → preferred hospital services (first match wins; all are acceptable).
const EMERGENCY_SERVICE_MAP = {
  cardiac:   ['cardiac', 'emergency'],
  trauma:    ['trauma', 'surgery', 'emergency'],
  accident:  ['trauma', 'surgery', 'emergency'],
  obstetric: ['maternity', 'emergency'],
  pediatric: ['pediatric', 'emergency'],
  general:   ['general', 'emergency'],
  other:     ['general', 'emergency'],
};

const parseServices = (s) =>
  (s ? String(s).split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) : []);

const preferredServicesFor = (emergencyType) =>
  EMERGENCY_SERVICE_MAP[(emergencyType || 'general').toLowerCase()] || EMERGENCY_SERVICE_MAP.general;

/**
 * All receiving hospitals (with a known location), each annotated with distance from
 * an optional origin point and whether it can treat the given emergency type.
 */
const listHospitals = async ({ fromLat, fromLng, emergencyType } = {}) => {
  const rows = await db.query(
    `SELECT id, name, district, region, hospital_lat, hospital_lng, services, contact_phone
       FROM tenants
      WHERE is_active = 1 AND is_receiving_hospital = 1
        AND hospital_lat IS NOT NULL AND hospital_lng IS NOT NULL`
  );
  // Ordered preference: index 0 = the SPECIALISED service for this emergency (e.g.
  // 'cardiac'), later entries = generic fallbacks ('emergency'/'general'). A hospital's
  // matchRank = the best (lowest) preference index it can satisfy; Infinity = cannot
  // treat at all. We rank by matchRank first (so a specialised hospital beats a nearer
  // generic ER), THEN by distance — this is what "choose by the services the hospital
  // offers" means. The driver/client can still override with any hospital.
  const preferred = preferredServicesFor(emergencyType);
  const hasOrigin = fromLat != null && fromLng != null;

  return rows
    .map((h) => {
      const services = parseServices(h.services);
      let matchRank = Infinity;
      if (emergencyType) {
        for (let i = 0; i < preferred.length; i++) {
          if (services.includes(preferred[i])) { matchRank = i; break; }
        }
      } else {
        matchRank = 0;
      }
      const distanceKm = hasOrigin
        ? Math.round(haversine.calculateDistance(Number(fromLat), Number(fromLng), Number(h.hospital_lat), Number(h.hospital_lng)) * 100) / 100
        : null;
      return {
        id: h.id,
        name: h.name,
        district: h.district,
        region: h.region,
        lat: Number(h.hospital_lat),
        lng: Number(h.hospital_lng),
        services,
        contactPhone: h.contact_phone || null,
        canTreat: matchRank !== Infinity,
        specialised: matchRank === 0 && !!emergencyType,
        matchedService: matchRank !== Infinity ? preferred[matchRank] : null,
        distanceKm,
      };
    })
    .sort((a, b) => {
      if (a.canTreat !== b.canTreat) return a.canTreat ? -1 : 1;     // treatable first
      if (a.specialised !== b.specialised) return a.specialised ? -1 : 1; // specialised first
      return (a.distanceKm ?? 1e9) - (b.distanceKm ?? 1e9);          // then nearest
    });
};

/**
 * The single best destination hospital for an emergency from (fromLat,fromLng):
 * nearest hospital that can treat it; if none can, the nearest hospital overall.
 */
const recommendHospital = async (emergencyType, fromLat, fromLng) => {
  const list = await listHospitals({ fromLat, fromLng, emergencyType });
  if (!list.length) return null;
  return list.find((h) => h.canTreat) || list[0];
};

module.exports = { listHospitals, recommendHospital, preferredServicesFor, EMERGENCY_SERVICE_MAP };
