/**
 * Client Request Tracking Page
 * Shows live ambulance positions for active requests — supports multiple ambulances.
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, Link } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import MapComponent, { AmbulanceMarker, ClientMarker } from '@/components/data/MapComponent';
import { websocketService } from '@/services/websocketService';
import { showToast } from '@/components/ui/Toast';
import { useAuthStore } from '@/stores/authStore';
import { geoSupported } from '@/utils/geo';

const AMBULANCE_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#A855F7', '#F97316'];

// Decode a Google encoded polyline into {lat,lng} points (mirrors mobile RequestTrackingScreen).
const decodePolyline = (encoded: string): { lat: number; lng: number }[] => {
  const points: { lat: number; lng: number }[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    let b: number, shift = 0, result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    shift = 0; result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }
  return points;
};

const STATUS_MSG: Record<string, string> = {
  pending: 'Finding nearest ambulance...',
  in_progress: 'Ambulance is on the way',
  partially_accepted: 'Ambulances being assigned...',
  transporting: 'You are being transported to hospital',
  completed: 'Trip completed — you are safe',
  cancelled: 'Request was cancelled',
  cancelled_admin: 'Request was cancelled by admin',
  failed: 'No ambulance could be dispatched. Please call emergency services.',
};

interface Assignment {
  id: number;
  ambulanceId: number;
  driverName?: string;
  driverPhone?: string;
  plateNumber?: string;
  status: string;
  roadDurationS?: number;
}

interface LivePos {
  lat: number;
  lng: number;
  speed?: number;
  heading?: number;
}

const TrackingPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const requestId = parseInt(id ?? '0');
  const { user } = useAuthStore();

  const [request, setRequest] = useState<any>(null);
  const [assignments, setAssignments] = useState<Assignment[]>([]);
  const [ambulancePositions, setAmbulancePositions] = useState<Record<number, LivePos>>({});
  const [routePath, setRoutePath] = useState<{ lat: number; lng: number }[]>([]);
  // Live road distance + ETA from the nearest ambulance to the scene, refreshed as
  // the ambulance moves so the client watches the gap close in real time.
  const [liveDistanceKm, setLiveDistanceKm] = useState<number | null>(null);
  const [liveEtaMin, setLiveEtaMin] = useState<number | null>(null);
  const lastRouteFetch = useRef<{ lat: number; lng: number } | null>(null);
  const [wsStatus, setWsStatus] = useState<string | null>(null);
  const geoWatchId = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [cancelling, setCancelling] = useState(false);
  // Feedback modal state
  const [showFeedback, setShowFeedback] = useState(false);
  const [hasFeedback, setHasFeedback] = useState(false);
  const [rating, setRating] = useState(0);
  const [responseTimeRating, setResponseTimeRating] = useState(0);
  const [driverConductRating, setDriverConductRating] = useState(0);
  const [vehicleConditionRating, setVehicleConditionRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submittingFeedback, setSubmittingFeedback] = useState(false);

  const loadRequest = useCallback(async () => {
    try {
      const res = await apiClient.get(`/requests/${requestId}`);
      const data = res.data?.data;
      setRequest(data);
      setAssignments(data?.assignments ?? []);
      if (data?.hasFeedback) setHasFeedback(true);
    } catch (_) { /* surfaced via UI state; ignore transient fetch errors */ } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    loadRequest();
  }, [loadRequest]);

  // Self-healing safety net: a WebSocket event can be missed (reconnect) or never arrive
  // for a request that started as pending_no_units (no assignment to subscribe to yet).
  // Re-fetch every 12s until the trip is terminal so the screen always reflects reality
  // — the assigned ambulance + live status — even if a live event was dropped.
  useEffect(() => {
    const st = request?.status;
    if (st === 'completed' || st === 'cancelled' || st === 'cancelled_admin') return;
    const t = setInterval(() => { loadRequest(); }, 12000);
    return () => clearInterval(t);
  }, [request?.status, loadRequest]);

  // Subscribe to ambulance positions via WebSocket location_update
  useEffect(() => {
    const handleLocationUpdate = (data: any) => {
      const ambId = data.ambulanceId ?? data.ambulance_id;
      if (ambId && assignments.some(a => a.ambulanceId === ambId)) {
        setAmbulancePositions(prev => ({
          ...prev,
          [ambId]: { lat: data.lat, lng: data.lng, speed: data.speed_kmh, heading: data.heading },
        }));
      }
    };

    const handleRequestUpdated = (data: any) => {
      if (data?.requestId === requestId || data?.requestId === String(requestId)) {
        if (data.status) setWsStatus(data.status);
        loadRequest();
      }
    };

    const handleDestinationSet = (data: any) => {
      if (data?.requestId === requestId || data?.requestId === String(requestId)) loadRequest();
    };

    websocketService.on('location_update', handleLocationUpdate);
    websocketService.on('request_updated', handleRequestUpdated);
    websocketService.on('destination_set', handleDestinationSet);
    return () => {
      websocketService.off('location_update', handleLocationUpdate);
      websocketService.off('request_updated', handleRequestUpdated);
      websocketService.off('destination_set', handleDestinationSet);
    };
  }, [requestId, assignments, loadRequest]);

  // Draw the road route from the nearest ambulance to the scene (parity with the
  // mobile route line). Re-fetches as the ambulance position updates.
  const liveStatus = wsStatus ?? request?.status;
  const firstAmbId = assignments[0]?.ambulanceId;
  const firstAmbPos = firstAmbId != null ? ambulancePositions[firstAmbId] : undefined;
  const sceneLatNum = request?.sceneLat != null ? Number(request.sceneLat) : null;
  const sceneLngNum = request?.sceneLng != null ? Number(request.sceneLng) : null;
  // Destination hospital + transport phase: once on board, route to the hospital.
  const isTransporting = liveStatus === 'transporting';
  const hospital = request?.destinationLat != null && request?.destinationLng != null
    ? { lat: Number(request.destinationLat), lng: Number(request.destinationLng), name: request?.destinationAddress || 'Hospital' }
    : null;
  const targetLat = isTransporting && hospital ? hospital.lat : sceneLatNum;
  const targetLng = isTransporting && hospital ? hospital.lng : sceneLngNum;
  // Force a route re-fetch the moment the target switches scene → hospital.
  useEffect(() => { lastRouteFetch.current = null; }, [targetLat, targetLng]);
  useEffect(() => {
    if (!firstAmbPos || targetLat == null || targetLng == null) { setRoutePath([]); return; }
    // Throttle: only re-fetch the route once the ambulance has moved ~150 m, so a
    // 5 s GPS ping cadence doesn't trigger a Routes API call every tick.
    const prev = lastRouteFetch.current;
    const moved = !prev || Math.abs(firstAmbPos.lat - prev.lat) > 0.0015 || Math.abs(firstAmbPos.lng - prev.lng) > 0.0015;
    if (!moved) return;
    lastRouteFetch.current = { lat: firstAmbPos.lat, lng: firstAmbPos.lng };
    let cancelled = false;
    (async () => {
      try {
        const res = await apiClient.get('/location/directions', {
          params: { originLat: firstAmbPos.lat, originLng: firstAmbPos.lng, destLat: targetLat, destLng: targetLng },
        });
        const d = res.data?.data ?? res.data;
        const encoded = d?.polyline ?? d?.encodedPolyline ?? d?.overviewPolyline;
        if (!cancelled && typeof encoded === 'string' && encoded.length) {
          // Connect the road route to the actual markers: ambulance → road → target.
          setRoutePath([
            { lat: firstAmbPos.lat, lng: firstAmbPos.lng },
            ...decodePolyline(encoded),
            { lat: targetLat, lng: targetLng },
          ]);
        }
        // Surface the live distance + ETA (was previously discarded).
        if (!cancelled && d) {
          if (d.distanceKm != null) setLiveDistanceKm(Number(d.distanceKm));
          if (d.etaMinutes != null) setLiveEtaMin(Number(d.etaMinutes));
        }
      } catch { /* fall back to no route line */ }
    })();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [firstAmbPos?.lat, firstAmbPos?.lng, targetLat, targetLng]);

  // Stream the client's own live location to assigned drivers during an active
  // trip (parity with the mobile client GPS push → /location/client-update).
  useEffect(() => {
    const active = ['accepted', 'in_progress', 'transporting', 'partially_accepted'].includes(liveStatus);
    if (user?.role !== 'client' || !active || !geoSupported()) return;
    geoWatchId.current = navigator.geolocation.watchPosition(
      (pos) => {
        apiClient.post('/location/client-update', {
          requestId,
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy_m: pos.coords.accuracy,
          ts: Math.floor(Date.now() / 1000),
        }).catch(() => {});
      },
      () => {},
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 15000 },
    );
    return () => {
      if (geoWatchId.current != null) {
        navigator.geolocation.clearWatch(geoWatchId.current);
        geoWatchId.current = null;
      }
    };
  }, [liveStatus, user?.role, requestId]);

  const handleCancel = async () => {
    if (!window.confirm('Cancel this request?')) return;
    setCancelling(true);
    try {
      await apiClient.patch(`/requests/${requestId}/cancel`, {});
      loadRequest();
    } catch (err: any) {
      alert(err.response?.data?.error?.message || 'Failed to cancel request');
    } finally {
      setCancelling(false);
    }
  };

  const handleFeedbackSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) return;
    setSubmittingFeedback(true);
    try {
      await apiClient.post(`/requests/${requestId}/feedback`, {
        rating,
        comment: comment.trim() || undefined,
        response_time_rating: responseTimeRating || undefined,
        driver_conduct_rating: driverConductRating || undefined,
        vehicle_condition_rating: vehicleConditionRating || undefined,
      });
      showToast('Feedback submitted. Thank you!', 'success');
      setHasFeedback(true);
      setShowFeedback(false);
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || 'Failed to submit feedback', 'error');
    } finally {
      setSubmittingFeedback(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-red-600 mx-auto" />
          <p className="mt-3 text-gray-500 text-sm">Loading...</p>
        </div>
      </div>
    );
  }

  if (!request) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500">Request not found.</p>
        <Link to="/my-requests" className="text-blue-600 text-sm mt-2 inline-block">View all requests</Link>
      </div>
    );
  }

  const status = wsStatus ?? request.status;
  const canCancel = ['pending', 'in_progress', 'partially_accepted'].includes(status);
  const isCompleted = status === 'completed';
  // A non-emergency BOOKING is assigned by a hospital admin (not auto-dispatched to the
  // nearest unit), so it must not show the emergency "Finding nearest ambulance…" copy.
  const isNonEmergency = request.requestType === 'non_emergency';
  const bookingStatusMsg =
    status === 'pending' ? (assignments.length > 0 ? 'Ambulance assigned — awaiting driver confirmation' : 'Booking received — awaiting hospital assignment')
    : status === 'in_progress' ? 'Driver assigned — coming for your pickup'
    : status === 'transporting' ? 'On the way to your destination'
    : status === 'completed' ? 'Trip completed'
    : (STATUS_MSG[status] ?? status.replace(/_/g, ' '));
  // Emergency dual-confirm: while still 'pending' BUT an ambulance is already assigned,
  // the hospital has approved (Step 1) and we await the driver's confirm (Step 2).
  const displayStatusMsg = isNonEmergency
    ? bookingStatusMsg
    : (status === 'pending' && assignments.length > 0
        ? 'Hospital approved — connecting you with a driver…'
        : (STATUS_MSG[status] ?? status.replace(/_/g, ' ')));
  // The client's own scene location is shown as a human figure (the client),
  // with the assigned ambulances converging on it as vehicle icons.
  const sceneClient: ClientMarker[] = request.sceneLat
    ? [{ id: request.id, lat: Number(request.sceneLat), lng: Number(request.sceneLng) }]
    : [];

  const ambMarkers: AmbulanceMarker[] = assignments.map((a, idx) => {
    const pos = ambulancePositions[a.ambulanceId];
    if (!pos) return null;
    return {
      id: a.ambulanceId,
      plateNumber: a.plateNumber ?? `Amb ${idx + 1}`,
      status: a.status === 'accepted' ? 'en_route' : (a.status || 'en_route'),
      lat: pos.lat,
      lng: pos.lng,
      heading: pos.heading,
      speed: pos.speed,
    } as AmbulanceMarker;
  }).filter(Boolean) as AmbulanceMarker[];

  const mapCenter = ambMarkers.length > 0
    ? { lat: ambMarkers[0].lat, lng: ambMarkers[0].lng }
    : (request.sceneLat ? { lat: Number(request.sceneLat), lng: Number(request.sceneLng) } : undefined);

  return (
    <div className="max-w-3xl mx-auto space-y-4">
      {/* Feedback Modal */}
      {showFeedback && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
            <div className="p-5 border-b border-gray-100">
              <h2 className="text-lg font-semibold text-gray-900">Rate Your Experience</h2>
              <p className="text-sm text-gray-500 mt-0.5">Trip #{requestId}</p>
            </div>
            <form onSubmit={handleFeedbackSubmit} className="p-5 space-y-3">
              {[
                { label: 'Overall Rating *', val: rating, set: setRating },
                { label: 'Response Time', val: responseTimeRating, set: setResponseTimeRating },
                { label: 'Driver Conduct', val: driverConductRating, set: setDriverConductRating },
                { label: 'Vehicle Condition', val: vehicleConditionRating, set: setVehicleConditionRating },
              ].map(({ label, val, set }) => (
                <div key={label} className="flex items-center justify-between py-1.5">
                  <span className="text-sm text-gray-700">{label}</span>
                  <div className="flex gap-1">
                    {[1, 2, 3, 4, 5].map(s => (
                      <button key={s} type="button" onClick={() => set(s)}
                        className={`text-lg leading-none ${s <= val ? 'text-yellow-400' : 'text-gray-300'}`}>★</button>
                    ))}
                  </div>
                </div>
              ))}
              <textarea
                value={comment}
                onChange={e => setComment(e.target.value)}
                placeholder="Additional comments (optional)"
                rows={3}
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm resize-none mt-1"
              />
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setShowFeedback(false)} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">
                  Skip
                </button>
                <button type="submit" disabled={rating === 0 || submittingFeedback}
                  className="px-4 py-2 bg-yellow-500 text-white rounded-lg text-sm font-medium hover:bg-yellow-600 disabled:opacity-50">
                  {submittingFeedback ? 'Submitting...' : 'Submit Feedback'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold text-gray-900">Request #{request.id}</h1>
          <p className="text-sm text-gray-500 capitalize">{status.replace(/_/g, ' ')}</p>
        </div>
        <Link to="/my-requests" className="text-sm text-blue-600 hover:underline">← All Requests</Link>
      </div>

      {/* Status Banner */}
      <div className={`rounded-lg px-4 py-3 text-sm font-medium ${
        status === 'completed' ? 'bg-green-100 text-green-800' :
        status.includes('cancel') || status === 'failed' ? 'bg-red-100 text-red-800' :
        'bg-blue-100 text-blue-800'
      }`}>
        {isTransporting && hospital ? `Transporting you to ${hospital.name}` : displayStatusMsg}
        {!isCompleted && liveDistanceKm != null && (
          <span className="ml-2 font-bold">
            {isTransporting && hospital
              ? `· 🏥 ${liveDistanceKm.toFixed(1)} km to hospital`
              : `· 🚑 ${liveDistanceKm.toFixed(1)} km away`}
            {liveEtaMin != null ? ` · ETA ~${liveEtaMin} min` : ''}
          </span>
        )}
      </div>

      {/* Live Map */}
      <div className="bg-white rounded-lg shadow overflow-hidden h-72">
        <MapComponent
          ambulances={ambMarkers}
          clients={sceneClient}
          routePath={routePath}
          hospital={hospital}
          center={mapCenter ?? { lat: 2.7747, lng: 32.2989 }}
          zoom={ambMarkers.length > 0 ? 14 : 13}
        />
      </div>

      {/* Ambulance list */}
      {assignments.length > 0 && (
        <div className="bg-white rounded-lg shadow p-4">
          <h2 className="text-sm font-semibold text-gray-700 mb-3">
            {assignments.length} Ambulance{assignments.length !== 1 ? 's' : ''} Assigned
          </h2>
          <div className="space-y-3">
            {assignments.map((a, idx) => {
              const color = AMBULANCE_COLORS[idx % AMBULANCE_COLORS.length];
              const pos = ambulancePositions[a.ambulanceId];
              // Primary (nearest) unit shows the LIVE ETA that updates as it drives.
              const etaMin = (idx === 0 && liveEtaMin != null)
                ? liveEtaMin
                : (a.roadDurationS ? Math.round(a.roadDurationS / 60) : null);
              return (
                <div key={a.id} className="flex items-start gap-3 p-3 rounded-lg bg-gray-50">
                  <div className="w-3 h-3 rounded-full mt-1 flex-shrink-0" style={{ backgroundColor: color }} />
                  <div className="flex-1">
                    <p className="font-medium text-sm text-gray-900">
                      Ambulance {idx + 1}{a.plateNumber ? ` — ${a.plateNumber}` : ''}
                    </p>
                    {a.driverName && <p className="text-xs text-gray-500">Driver: {a.driverName}</p>}
                    {a.driverPhone && status !== 'completed' && (
                      <a href={`tel:${a.driverPhone}`} className="inline-block mt-1 px-3 py-1 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-bold">📞 Call Driver</a>
                    )}
                    {etaMin != null && (
                      <p className="text-xs font-medium text-red-600 mt-1">ETA ~{etaMin} min</p>
                    )}
                  </div>
                  <div className="text-right">
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-200 text-gray-700 capitalize">
                      {a.status.replace(/_/g, ' ')}
                    </span>
                    {pos ? (
                      <p className="text-xs text-green-600 mt-1">● Live GPS</p>
                    ) : (
                      <p className="text-xs text-gray-400 mt-1">No GPS yet</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Cancel button */}
      {canCancel && (
        <div className="flex justify-end">
          <button
            onClick={handleCancel}
            disabled={cancelling}
            className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700 disabled:opacity-50"
          >
            {cancelling ? 'Cancelling...' : 'Cancel Request'}
          </button>
        </div>
      )}

      {/* Rate Experience button (completed trips) */}
      {isCompleted && !hasFeedback && (
        <div className="flex justify-center">
          <button
            onClick={() => setShowFeedback(true)}
            className="px-6 py-3 bg-yellow-500 text-white rounded-xl font-bold hover:bg-yellow-600 shadow"
          >
            ⭐ Rate Your Experience
          </button>
        </div>
      )}
      {isCompleted && hasFeedback && (
        <div className="flex justify-center">
          <span className="px-4 py-2 bg-yellow-50 text-yellow-700 rounded-lg text-sm font-medium border border-yellow-200">
            ★ Feedback submitted — Thank you!
          </span>
        </div>
      )}
    </div>
  );
};

export default TrackingPage;
