import React, { useEffect, useMemo, useState } from 'react';
import { useFleetStore } from '@/stores/fleetStore';
import { useAuthStore } from '@/stores/authStore';
import MapComponent, { AmbulanceMarker, ClientMarker, RequestMarker } from '@/components/data/MapComponent';
import { num } from '@/utils/coords';

const DEFAULT_CENTER = { lat: 2.7747, lng: 32.2989 };

const STATUS_BADGE: Record<string, string> = {
  available:    'bg-green-100 text-green-800',
  en_route:     'bg-blue-100 text-blue-800',
  transporting: 'bg-purple-100 text-purple-800',
  offline:      'bg-gray-100 text-gray-800',
};

const LiveMapPage: React.FC = () => {
  const {
    ambulances, livePositions, clientPositions, requestPins,
    fetchFleet, fetchFleetLocations, fetchRequestPins,
  } = useFleetStore();

  const { user, actingTenantId } = useAuthStore();
  // A super admin must explicitly choose a tenant before any live deployments are
  // shown (per requirement: "must choose which tenant's ambulances to view").
  const needsTenantSelection = user?.role === 'super_admin' && !actingTenantId;

  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [showAmbulances, setShowAmbulances] = useState(true);
  const [showRequests, setShowRequests] = useState(true);
  const [showClients, setShowClients] = useState(true);

  useEffect(() => {
    if (needsTenantSelection) return; // wait for the SA to pick a tenant
    fetchFleet();
    fetchFleetLocations();
    fetchRequestPins();
    // Safety re-seed: WebSocket `ambulance_moved` is the primary realtime channel,
    // but a missed event (WS reconnect, backend restart, or the page opened before a
    // unit was deployed) would otherwise leave a deployed ambulance off the map until
    // a manual reload. Re-pull /location/fleet + the fleet list every 15 s so any
    // deployed unit under this tenant appears within one cycle regardless of WS state.
    const posInterval = setInterval(() => { fetchFleet(); fetchFleetLocations(); }, 15000);
    // Refresh request pins every 30 s
    const pinInterval = setInterval(fetchRequestPins, 30000);
    return () => { clearInterval(posInterval); clearInterval(pinInterval); };
    // Re-run when the SA switches tenant so the map reloads scoped to the new tenant.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needsTenantSelection, actingTenantId]);

  // Build markers straight from the live /location/fleet feed (authoritative for which
  // units are live/deployed) — NOT by intersecting with the /ambulances list, which could
  // silently HIDE a live unit that wasn't in that list (mobile renders the feed directly).
  // The plate/model/status labels come from the ambulances list (camelCased by apiClient),
  // with a `#id` fallback so a unit is never hidden just for lacking a label.
  const markers = useMemo<AmbulanceMarker[]>(() => {
    const byId = new Map(ambulances.map((a) => [a.id, a]));
    return Object.entries(livePositions).map(([idStr, pos]) => {
      const id = Number(idStr);
      const a = byId.get(id);
      return {
        id,
        plateNumber: a?.plateNumber ?? `#${id}`,
        model:       a?.model,
        status:      a?.status ?? 'available',
        lat:         pos.lat,
        lng:         pos.lng,
        heading:     pos.heading,
        speed:       pos.speed,
        incident:    pos.incident,
        incidentSeverity: pos.incidentSeverity,
      };
    });
  }, [ambulances, livePositions]);

  const clientMarkers = useMemo<ClientMarker[]>(() =>
    Object.entries(clientPositions).map(([id, pos]) => ({
      id: parseInt(id),
      lat: pos.lat,
      lng: pos.lng,
    })),
  [clientPositions]);

  const requestMarkers = useMemo<RequestMarker[]>(() =>
    requestPins.map((rp) => ({
      id: rp.id,
      lat: rp.sceneLat,
      lng: rp.sceneLng,
      type: rp.requestType,
      label: `#${rp.id}`,
    })),
  [requestPins]);

  // Frame ALL markers: centre on their bounding-box centre and pick a zoom that fits
  // their span. This shows a single far-away unit AND a wide-spread fleet, where the old
  // "average centre + fixed zoom 13" left markers off-screen (the average of spread-out
  // units is empty space, and zoom 13 only shows ~5km).
  const { mapCenter, mapZoom } = useMemo(() => {
    if (markers.length === 0) return { mapCenter: DEFAULT_CENTER, mapZoom: 11 };
    const lats = markers.map((m) => m.lat), lngs = markers.map((m) => m.lng);
    const minLat = Math.min(...lats), maxLat = Math.max(...lats);
    const minLng = Math.min(...lngs), maxLng = Math.max(...lngs);
    const center = { lat: (minLat + maxLat) / 2, lng: (minLng + maxLng) / 2 };
    // Span (deg) → zoom ≈ log2(360/span); floor the span so a single point isn't 0.
    const span = Math.max(maxLat - minLat, maxLng - minLng, 0.003);
    const zoom = Math.max(4, Math.min(15, Math.floor(Math.log2(360 / span)) - 1));
    return { mapCenter: center, mapZoom: zoom };
  }, [markers]);

  const activeCount  = ambulances.filter((a) => a.status !== 'offline').length;
  const onRouteCount = ambulances.filter((a) => a.status === 'en_route' || a.status === 'transporting').length;
  const pendingCount = requestPins.filter((r) => r.status === 'pending').length;

  // Super admin hasn't picked a tenant yet — prompt them to choose one. The tenant
  // switcher lives in the top bar; selecting a tenant scopes the live map to it.
  if (needsTenantSelection) {
    return (
      <div className="flex flex-col items-center justify-center h-[70vh] text-center">
        <div className="text-6xl mb-4">🏥</div>
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Select a tenant to view live deployments</h1>
        <p className="text-gray-600 max-w-md">
          Use the <span className="font-semibold">tenant switcher</span> at the top of the page to choose
          which hospital/organisation's ambulances you want to track in real time.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Live Fleet Map</h1>
          <p className="text-gray-600">Real-time tracking of all ambulances and requests</p>
        </div>
        <div className="flex flex-wrap gap-2 sm:gap-4 text-sm">
          <div className="bg-white rounded-lg shadow px-4 py-2 text-center">
            <p className="text-2xl font-bold text-gray-900">{ambulances.length}</p>
            <p className="text-gray-500">Total</p>
          </div>
          <div className="bg-white rounded-lg shadow px-4 py-2 text-center">
            <p className="text-2xl font-bold text-green-600">{activeCount}</p>
            <p className="text-gray-500">Active</p>
          </div>
          <div className="bg-white rounded-lg shadow px-4 py-2 text-center">
            <p className="text-2xl font-bold text-blue-600">{onRouteCount}</p>
            <p className="text-gray-500">On Route</p>
          </div>
          <div className="bg-white rounded-lg shadow px-4 py-2 text-center">
            <p className="text-2xl font-bold text-red-600">{pendingCount}</p>
            <p className="text-gray-500">Pending</p>
          </div>
        </div>
      </div>

      {/* Layer toggle controls */}
      <div className="flex flex-wrap gap-2">
        <button
          onClick={() => setShowAmbulances(v => !v)}
          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
            showAmbulances
              ? 'bg-blue-600 text-white border-blue-600'
              : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
          }`}
        >
          🚑 Ambulances ({markers.length})
        </button>
        <button
          onClick={() => setShowRequests(v => !v)}
          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
            showRequests
              ? 'bg-red-600 text-white border-red-600'
              : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
          }`}
        >
          📍 Requests ({requestMarkers.length})
        </button>
        <button
          onClick={() => setShowClients(v => !v)}
          className={`px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
            showClients
              ? 'bg-orange-500 text-white border-orange-500'
              : 'bg-white text-gray-600 border-gray-300 hover:border-gray-400'
          }`}
        >
          👤 Live Clients ({clientMarkers.length})
        </button>
      </div>

      {/* Stack vertically on small screens so the map is never squeezed to nothing by
          the side panel. On large screens go side-by-side and size the map to the
          AVAILABLE viewport (viewport minus the header/top-bar ≈ 12rem), clamped so it
          never exceeds the screen (no full-page scroll just to see the map) nor collapses
          on short windows. This makes the map adjust to any resolution instead of a fixed
          height. The side panel list scrolls internally, so nothing is ever hidden. */}
      <div className="flex flex-col lg:flex-row gap-4 lg:h-[calc(100vh-12rem)] lg:min-h-[420px] lg:max-h-[680px]">
        {/* Map */}
        <div className="flex-1 h-[55vh] min-h-[300px] lg:h-auto bg-white rounded-lg shadow overflow-hidden">
          <MapComponent
            ambulances={showAmbulances ? markers : []}
            requests={showRequests ? requestMarkers : []}
            clients={showClients ? clientMarkers : []}
            center={mapCenter}
            zoom={mapZoom}
            onAmbulanceClick={setSelectedId}
          />
        </div>

        {/* Sidebar */}
        <div className="w-full lg:w-72 h-[55vh] lg:h-auto bg-white rounded-lg shadow flex flex-col">
          <div className="p-4 border-b">
            <h2 className="font-semibold text-gray-900">Fleet Status</h2>
            <p className="text-xs text-gray-500 mt-0.5">{markers.length} live position{markers.length !== 1 ? 's' : ''}</p>
          </div>

          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {ambulances.length === 0 && (
              <p className="text-sm text-gray-400 text-center mt-8">No ambulances found</p>
            )}
            {ambulances.map((amb) => {
              const pos = livePositions[amb.id];
              return (
                <button
                  key={amb.id}
                  onClick={() => setSelectedId(amb.id === selectedId ? null : amb.id)}
                  className={`w-full text-left p-3 rounded-lg border transition-colors ${
                    amb.id === selectedId
                      ? 'border-blue-400 bg-blue-50'
                      : 'border-transparent bg-gray-50 hover:bg-gray-100'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm text-gray-900">{amb.plateNumber}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[amb.status] ?? STATUS_BADGE.offline}`}>
                      {amb.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  {amb.model && <p className="text-xs text-gray-500 mt-0.5">{amb.model}</p>}
                  {pos ? (
                    <p className="text-xs text-gray-400 mt-1">
                      {num(pos.lat).toFixed(4)}, {num(pos.lng).toFixed(4)}
                      {pos.speed != null && ` · ${Math.round(num(pos.speed))} km/h`}
                      {pos.ts && ` · ${new Date(pos.ts * 1000).toLocaleTimeString()}`}
                    </p>
                  ) : (
                    <p className="text-xs text-gray-300 mt-1">No position data</p>
                  )}
                </button>
              );
            })}

            {/* Pending requests section */}
            {requestPins.length > 0 && (
              <>
                <div className="pt-2 pb-1">
                  <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Active Requests</p>
                </div>
                {requestPins.map((rp) => (
                  <div
                    key={rp.id}
                    className="p-2 rounded-lg bg-red-50 border border-red-100"
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-medium text-gray-800">#{rp.id}</span>
                      <span className={`px-1.5 py-0.5 rounded text-xs ${
                        rp.requestType === 'emergency' ? 'bg-red-100 text-red-700' : 'bg-blue-100 text-blue-700'
                      }`}>
                        {rp.requestType === 'emergency' ? rp.emergencyType ?? 'Emergency' : 'Non-emergency'}
                      </span>
                    </div>
                    <p className="text-xs text-gray-500 mt-0.5">{rp.clientName}</p>
                    <p className="text-xs text-gray-400">{rp.status.replace(/_/g, ' ')}</p>
                  </div>
                ))}
              </>
            )}
          </div>

          <div className="p-3 border-t">
            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-gray-500">
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-green-500 inline-block" />Available</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-blue-500 inline-block" />En route</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-purple-500 inline-block" />Transporting</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-gray-400 inline-block" />Offline</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-red-500 inline-block" />Emergency req.</span>
              <span className="flex items-center gap-1"><span className="w-2 h-2 rounded-full bg-orange-400 inline-block" />Client position</span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default LiveMapPage;
