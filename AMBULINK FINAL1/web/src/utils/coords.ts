/**
 * Coordinate coercion helpers (web).
 *
 * The backend serialises MySQL DECIMAL columns (scene_lat, scene_lng, lat, lng…)
 * as JSON **strings**. Google Maps JS (@react-google-maps/api) requires numbers
 * for marker/center positions and throws
 *   InvalidValueError: not a LatLng or LatLngLiteral: in property lat: not a number
 * which breaks the map render. Always coerce coordinates through these helpers
 * before handing them to a Google Map.
 */

/** Coerce any value to a finite number, or return the fallback (default 0). */
export const num = (v: any, fallback = 0): number => {
  const n = typeof v === 'number' ? v : parseFloat(v);
  return Number.isFinite(n) ? n : fallback;
};

/** True when lat/lng coerce to a finite, non-(0,0) coordinate. */
export const isValidCoord = (lat: any, lng: any): boolean => {
  const la = num(lat, NaN);
  const lo = num(lng, NaN);
  return Number.isFinite(la) && Number.isFinite(lo) && !(la === 0 && lo === 0);
};

/** Numeric { lat, lng } from any inputs. */
export const toLatLng = (lat: any, lng: any): { lat: number; lng: number } => ({
  lat: num(lat),
  lng: num(lng),
});
