import React, { useCallback, useState, useRef, useEffect } from 'react';
import { GoogleMap, Marker, InfoWindow, Polyline, useJsApiLoader } from '@react-google-maps/api';
import { GOOGLE_MAPS_API_KEY } from '@/utils/constants';
import { num, isValidCoord } from '@/utils/coords';

export interface AmbulanceMarker {
  id: number;
  plateNumber: string;
  model?: string;
  status: string;
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  incident?: boolean;        // open high/critical incident → impaired/out of service
  incidentSeverity?: string;
}

export interface RequestMarker {
  id: number;
  lat: number;
  lng: number;
  type?: string;   // 'emergency' | 'non_emergency'
  label?: string;
}

export interface ClientMarker {
  id: number;
  lat: number;
  lng: number;
}

interface MapComponentProps {
  ambulances?: AmbulanceMarker[];
  requests?: RequestMarker[];
  clients?: ClientMarker[];
  center?: { lat: number; lng: number };
  zoom?: number;
  onAmbulanceClick?: (ambulanceId: number) => void;
  /** Decoded route to draw as a polyline (e.g. ambulance → scene), mirrors the mobile route line. */
  routePath?: { lat: number; lng: number }[];
  /** When set, clicking the map reports the clicked coordinate (used to let a client
   *  pin their location manually when browser geolocation is unavailable). */
  onMapClick?: (lat: number, lng: number) => void;
  /** Destination hospital marker (shown during the transport phase). */
  hospital?: { lat: number; lng: number; name?: string } | null;
  /** Auto-fit the viewport to ALL markers (like mobile's fitToCoordinates) instead of a
   *  fixed center/zoom — so widely-spread fleet units are never left off-screen. */
  fitToMarkers?: boolean;
}

const containerStyle = { width: '100%', height: '100%' };

const STATUS_COLOR: Record<string, string> = {
  available:    '#22c55e',
  en_route:     '#3b82f6',
  transporting: '#a855f7',
  on_scene:     '#a855f7',
  offline:      '#9ca3af',
};

const xmlEscape = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Build a self-contained ambulance marker icon: a small ambulance graphic
 * tinted by status with the vehicle's number plate shown on a pill directly
 * beneath it, so a fleet manager can read each deployed unit's plate straight
 * off the map. Returned as a data-URI SVG google.maps.Icon, anchored on the
 * vehicle body so it sits exactly on the live GPS coordinate. The plate is
 * baked into the image (rather than a separate Maps label) so it is always
 * visible and stays correctly positioned under the ambulance.
 */
const buildAmbulanceIcon = (amb: AmbulanceMarker): google.maps.Icon => {
  // A unit with an open high/critical incident is impaired / out of service — tint it
  // red and stamp a warning badge so a fleet manager sees at a glance which units are
  // down (these are also excluded from dispatch). Otherwise tint by operational status.
  const c = amb.incident ? '#dc2626' : (STATUS_COLOR[amb.status] ?? STATUS_COLOR.offline);
  const plate = (amb.plateNumber || `#${amb.id}`).toUpperCase();
  const pillW = Math.max(46, plate.length * 7 + 16);
  const svgW = Math.max(60, pillW + 6);
  const svgH = 62;
  const cx = svgW / 2;
  const badge = amb.incident
    ? `<circle cx='${cx + 13}' cy='9' r='7' fill='#dc2626' stroke='#fff' stroke-width='1.5'/>`
      + `<text x='${cx + 13}' y='12.5' text-anchor='middle' font-family='Arial' font-size='10' font-weight='bold' fill='#fff'>!</text>`
    : '';

  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${svgW}' height='${svgH}' viewBox='0 0 ${svgW} ${svgH}'>`
    + `<ellipse cx='${cx}' cy='34' rx='19' ry='3.5' fill='#000' opacity='0.18'/>`
    + `<rect x='${cx - 22}' y='9' width='30' height='20' rx='4' fill='#fff' stroke='${c}' stroke-width='2'/>`
    + `<path d='M${cx + 8} 13 L${cx + 21} 17 L${cx + 21} 29 L${cx + 8} 29 Z' fill='#fff' stroke='${c}' stroke-width='2'/>`
    + `<rect x='${cx + 11}' y='16' width='6' height='6' rx='1' fill='#bfdbfe'/>`
    + `<rect x='${cx - 22}' y='23' width='30' height='4' fill='${c}'/>`
    + `<rect x='${cx - 9}' y='12' width='4' height='10' fill='#e11d2a'/>`
    + `<rect x='${cx - 12}' y='15' width='10' height='4' fill='#e11d2a'/>`
    + `<rect x='${cx - 4}' y='5' width='8' height='4' rx='1.5' fill='${c}'/>`
    + `<circle cx='${cx - 10}' cy='30' r='4.5' fill='#1f2937'/>`
    + `<circle cx='${cx + 6}' cy='30' r='4.5' fill='#1f2937'/>`
    + `<circle cx='${cx - 10}' cy='30' r='1.7' fill='#cbd5e1'/>`
    + `<circle cx='${cx + 6}' cy='30' r='1.7' fill='#cbd5e1'/>`
    + `<rect x='${(svgW - pillW) / 2}' y='42' width='${pillW}' height='16' rx='4' fill='${amb.incident ? '#dc2626' : '#111827'}'/>`
    + `<text x='${cx}' y='53.5' text-anchor='middle' font-family='Arial,Helvetica,sans-serif' font-size='10' font-weight='bold' fill='#fff'>${xmlEscape(plate)}</text>`
    + badge
    + `</svg>`;

  return {
    url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
    scaledSize: new google.maps.Size(svgW, svgH),
    anchor: new google.maps.Point(cx, 19),
  };
};

/**
 * Client / patient marker — a human figure on a red disc, the visual counterpart
 * to the ambulance icon so a person reads as a person and a vehicle as a vehicle
 * on every live map. Anchored on the disc centre = exact GPS coordinate.
 */
const buildClientIcon = (): google.maps.Icon => {
  const w = 40, h = 48, cx = 20;
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${w}' height='${h}' viewBox='0 0 ${w} ${h}'>`
    + `<ellipse cx='${cx}' cy='44' rx='10' ry='3' fill='#000' opacity='0.18'/>`
    + `<circle cx='${cx}' cy='18' r='15' fill='#ef4444' stroke='#fff' stroke-width='2'/>`
    + `<circle cx='${cx}' cy='13' r='4.5' fill='#fff'/>`
    + `<path d='M${cx - 7} 26 C${cx - 7} 19, ${cx + 7} 19, ${cx + 7} 26 Z' fill='#fff'/>`
    + `</svg>`;
  return {
    url: 'data:image/svg+xml;charset=UTF-8,' + encodeURIComponent(svg),
    scaledSize: new google.maps.Size(w, h),
    anchor: new google.maps.Point(cx, 18),
  };
};

const MapComponent: React.FC<MapComponentProps> = ({
  ambulances = [],
  requests = [],
  clients = [],
  center = { lat: 2.7747, lng: 32.2989 },
  zoom = 13,
  onAmbulanceClick,
  routePath = [],
  onMapClick,
  hospital,
  fitToMarkers = false,
}) => {
  const { isLoaded, loadError } = useJsApiLoader({
    id: 'ambulink-google-map',
    googleMapsApiKey: GOOGLE_MAPS_API_KEY,
  });

  const [selected, setSelected] = useState<AmbulanceMarker | null>(null);
  const mapRef = useRef<google.maps.Map | null>(null);

  const handleMapClick = useCallback((e: google.maps.MapMouseEvent) => {
    setSelected(null);
    if (onMapClick && e.latLng) onMapClick(e.latLng.lat(), e.latLng.lng());
  }, [onMapClick]);

  // Coerce ALL coordinates to numbers and drop invalid ones — Google Maps JS
  // throws on string/NaN coordinates (API DECIMAL fields arrive as strings).
  const safeCenter = { lat: num(center?.lat, 2.7747), lng: num(center?.lng, 32.2989) };
  const safeAmbulances = ambulances
    .filter((a) => isValidCoord(a.lat, a.lng))
    .map((a) => ({ ...a, lat: num(a.lat), lng: num(a.lng), heading: a.heading != null ? num(a.heading) : undefined, speed: a.speed != null ? num(a.speed) : undefined }));
  const safeRequests = requests
    .filter((r) => isValidCoord(r.lat, r.lng))
    .map((r) => ({ ...r, lat: num(r.lat), lng: num(r.lng) }));
  const safeClients = clients
    .filter((c) => isValidCoord(c.lat, c.lng))
    .map((c) => ({ ...c, lat: num(c.lat), lng: num(c.lng) }));
  const safeRoute = routePath
    .filter((p) => isValidCoord(p.lat, p.lng))
    .map((p) => ({ lat: num(p.lat), lng: num(p.lng) }));

  // ── Fit-to-markers (fleet map): frame ALL points so widely-spread units are never
  // left off-screen by a fixed center/zoom (which centred on the meaningless AVERAGE).
  const fitPoints = fitToMarkers
    ? [
        ...safeAmbulances.map((a) => ({ lat: a.lat, lng: a.lng })),
        ...safeClients.map((c) => ({ lat: c.lat, lng: c.lng })),
        ...safeRequests.map((r) => ({ lat: r.lat, lng: r.lng })),
        ...(hospital && isValidCoord(hospital.lat, hospital.lng) ? [{ lat: num(hospital.lat), lng: num(hospital.lng) }] : []),
      ]
    : [];
  const fitKey = fitPoints.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join('|');
  const doFit = useCallback(() => {
    const map = mapRef.current;
    if (!fitToMarkers || !map || fitPoints.length === 0) return;
    const bounds = new google.maps.LatLngBounds();
    fitPoints.forEach((p) => bounds.extend({ lat: p.lat, lng: p.lng }));
    map.fitBounds(bounds, 60);
    // A single / tightly-clustered marker would otherwise zoom to street level — cap it.
    google.maps.event.addListenerOnce(map, 'idle', () => {
      const z = map.getZoom();
      if (z != null && z > 15) map.setZoom(15);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fitToMarkers, fitKey]);
  const onMapLoad = useCallback((map: google.maps.Map) => { mapRef.current = map; doFit(); }, [doFit]);
  const onMapUnmount = useCallback(() => { mapRef.current = null; }, []);
  useEffect(() => { doFit(); }, [doFit]);

  if (loadError) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-100 rounded-lg">
        <div className="text-center text-red-500">
          <p className="font-medium">Failed to load Google Maps</p>
          <p className="text-xs mt-1 text-gray-400">Check your API key and network connection</p>
        </div>
      </div>
    );
  }

  if (!isLoaded) {
    return (
      <div className="w-full h-full flex items-center justify-center bg-gray-100 rounded-lg">
        <p className="text-gray-500 text-sm animate-pulse">Loading map...</p>
      </div>
    );
  }

  return (
    <GoogleMap
      mapContainerStyle={containerStyle}
      onLoad={onMapLoad}
      onUnmount={onMapUnmount}
      {...(fitToMarkers ? {} : { center: safeCenter, zoom })}
      onClick={handleMapClick}
      options={{
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: true,
        zoomControl: true,
      }}
    >
      {safeRoute.length > 1 && (
        <Polyline
          path={safeRoute}
          options={{ strokeColor: '#2563eb', strokeOpacity: 0.85, strokeWeight: 5 }}
        />
      )}

      {safeAmbulances.map((amb) => (
        <Marker
          key={`amb-${amb.id}`}
          position={{ lat: amb.lat, lng: amb.lng }}
          icon={buildAmbulanceIcon(amb)}
          title={`${amb.plateNumber}${amb.heading != null ? ` — ${Math.round(amb.heading)}°` : ''}${amb.speed != null ? ` — ${Math.round(amb.speed)} km/h` : ''}`}
          onClick={() => {
            setSelected(amb);
            onAmbulanceClick?.(amb.id);
          }}
        />
      ))}

      {safeRequests.map((req) => (
        <Marker
          key={`req-${req.id}`}
          position={{ lat: req.lat, lng: req.lng }}
          icon={
            req.type === 'non_emergency'
              ? 'https://maps.google.com/mapfiles/ms/icons/blue-dot.png'
              : 'https://maps.google.com/mapfiles/ms/icons/red-dot.png'
          }
          title={req.label ?? `Request #${req.id}`}
          label={req.label ? { text: req.label, fontSize: '10px', fontWeight: 'bold', color: '#fff' } : undefined}
        />
      ))}

      {safeClients.map((client) => (
        <Marker
          key={`client-${client.id}`}
          position={{ lat: client.lat, lng: client.lng }}
          icon={buildClientIcon()}
          title={`Client #${client.id}`}
        />
      ))}

      {hospital && isValidCoord(hospital.lat, hospital.lng) && (
        <Marker
          position={{ lat: num(hospital.lat), lng: num(hospital.lng) }}
          icon="https://maps.google.com/mapfiles/ms/icons/green-dot.png"
          title={hospital.name || 'Destination hospital'}
          label={{ text: '🏥', fontSize: '16px' }}
        />
      )}

      {selected && (
        <InfoWindow
          position={{ lat: selected.lat, lng: selected.lng }}
          onCloseClick={() => setSelected(null)}
        >
          <div className="text-sm min-w-[120px]">
            <p className="font-semibold text-gray-900">{selected.plateNumber}</p>
            {selected.model && <p className="text-gray-500 text-xs">{selected.model}</p>}
            <p className="mt-1 capitalize text-gray-700">
              {selected.status.replace(/_/g, ' ')}
            </p>
            {selected.speed != null && (
              <p className="text-xs text-gray-500">{Math.round(selected.speed)} km/h</p>
            )}
            {selected.heading != null && (
              <p className="text-xs text-gray-400">Heading: {Math.round(selected.heading)}&deg;</p>
            )}
          </div>
        </InfoWindow>
      )}
    </GoogleMap>
  );
};

export default MapComponent;
