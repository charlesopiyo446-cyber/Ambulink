/**
 * Coordinate coercion helpers.
 *
 * react-native-maps requires latitude/longitude to be JS **numbers**. The
 * backend serialises MySQL DECIMAL columns (scene_lat, scene_lng, …) as JSON
 * **strings**, and passing a string into a MapView region/marker/polyline
 * throws a fatal native crash:
 *   UnexpectedNativeTypeException: Value for longitude cannot be cast from String to Double
 *
 * Always run coordinates through these helpers before handing them to any
 * react-native-maps component (region, Marker, Polyline, animateCamera).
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

/** Build a numeric { latitude, longitude } from any lat/lng inputs. */
export const toLatLng = (lat: any, lng: any): { latitude: number; longitude: number } => ({
  latitude: num(lat),
  longitude: num(lng),
});

/** Build a numeric map region with sensible default deltas. */
export const toRegion = (
  lat: any,
  lng: any,
  latitudeDelta = 0.06,
  longitudeDelta = 0.06,
): { latitude: number; longitude: number; latitudeDelta: number; longitudeDelta: number } => ({
  latitude: num(lat),
  longitude: num(lng),
  latitudeDelta,
  longitudeDelta,
});
