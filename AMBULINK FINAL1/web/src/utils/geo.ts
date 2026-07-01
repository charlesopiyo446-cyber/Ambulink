/**
 * Browser geolocation helpers (shared across SOS, booking, driver deploy, tracking).
 *
 * The browser only exposes `navigator.geolocation` in a "secure context":
 * an https:// origin, or http://localhost / 127.0.0.1. Over a plain
 * http://<LAN-IP> origin the object is `undefined`, so calls made with
 * optional chaining (`navigator.geolocation?.…`) silently no-op — neither the
 * success nor the error callback ever fires. That left buttons stuck disabled
 * (SOS) or GPS streaming silently dead (driver deploy). These helpers make that
 * state explicit instead of hanging.
 */

export const GEO_INSECURE_MSG =
  'Location needs a secure connection. Open the app at https:// or on the computer running the server (localhost).';

/** True only when the browser actually exposes the Geolocation API (secure context). */
export function geoSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.geolocation;
}

/** Human-readable message for a GeolocationPositionError. */
export function geoErrorMessage(err: GeolocationPositionError): string {
  return err.code === 1
    ? 'Location access denied. Please allow location in your browser.'
    : err.code === 2
    ? 'Location unavailable. Check that GPS / location is enabled.'
    : 'Location request timed out. Please try again.';
}

export const DEFAULT_GEO_OPTS: PositionOptions = {
  enableHighAccuracy: true,
  timeout: 15000,
  maximumAge: 60000,
};

export interface GeoFix { lat: number; lng: number; accuracy: number }

/**
 * Acquire a one-shot position with a desktop-friendly fallback.
 *
 * A laptop/desktop has no GPS chip, so `enableHighAccuracy: true` makes the
 * browser wait for a GPS-grade fix that never arrives and then time out
 * ("unavailable"/"timed out"). We try high accuracy briefly (great on phones),
 * and on timeout/unavailable fall back to coarse WiFi/IP positioning, which is
 * what a desktop actually has. Permission-denied is not retried.
 *
 * Rejects with a ready-to-display message string.
 */
export function getPosition(): Promise<GeoFix> {
  return new Promise((resolve, reject) => {
    if (!geoSupported()) { reject(GEO_INSECURE_MSG); return; }
    const geo = navigator.geolocation;
    const ok = (pos: GeolocationPosition) =>
      resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy });
    geo.getCurrentPosition(
      ok,
      (err) => {
        if (err.code === err.PERMISSION_DENIED) { reject(geoErrorMessage(err)); return; }
        // Desktop fallback: coarse fix via WiFi/IP (no GPS hardware).
        geo.getCurrentPosition(ok, (e2) => reject(geoErrorMessage(e2)), {
          enableHighAccuracy: false,
          timeout: 20000,
          maximumAge: 120000,
        });
      },
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    );
  });
}
