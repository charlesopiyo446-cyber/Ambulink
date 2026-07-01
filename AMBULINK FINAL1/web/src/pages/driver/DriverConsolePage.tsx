import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useAuthStore } from '@/stores/authStore';
import apiClient from '@/services/apiClient';
import { websocketService } from '@/services/websocketService';
import { showToast } from '@/components/ui/Toast';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import MapComponent, { AmbulanceMarker, ClientMarker } from '@/components/data/MapComponent';
import { geoSupported, GEO_INSECURE_MSG } from '@/utils/geo';
import { GPS_DISPLAY_ACCURACY_MAX_M } from '@/utils/constants';

/**
 * Driver Console (web parity with the mobile Driver app)
 *   • Deploy / undeploy to an ambulance (self-deploy)
 *   • See the active assignment with distance + ETA + live map
 *   • Accept / decline, and progress trip status (en_route → on_scene → transporting → completed)
 *   • Stream the driver's GPS from the browser so the client/admin maps track them
 *   • File an incident report
 * Driver navigation is map-based here (vs turn-by-turn on the phone), since a
 * desktop has no in-car navigation hardware.
 */

const ACTIVE_REQUEST_STATUSES = ['pending', 'partially_accepted', 'accepted', 'in_progress', 'transporting'];

const STATUS_FLOW: Record<string, { label: string; next: string }> = {
  en_route: { label: 'Arrived at Scene', next: 'on_scene' },
  on_scene: { label: 'Patient On Board', next: 'on_board' },
  on_board: { label: 'Arrived at Hospital — Complete', next: 'completed' },
};

const driverStateFor = (assignmentStatus: string): string => {
  switch (assignmentStatus) {
    case 'on_scene': return 'on_scene';
    case 'transporting': case 'on_board': return 'transporting';
    case 'completed': return 'completed';
    default: return 'en_route';
  }
};

// Decode a Google encoded polyline into points (parity with the mobile NavigationScreen
// route line and the client TrackingPage).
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

const DriverConsolePage: React.FC = () => {
  const { user } = useAuthStore();
  const [deployment, setDeployment] = useState<any>(null);
  const [ambulances, setAmbulances] = useState<any[]>([]);
  const [selectedAmb, setSelectedAmb] = useState('');
  const [activeReq, setActiveReq] = useState<any>(null);
  const [myAssignment, setMyAssignment] = useState<any>(null);
  const [driverPos, setDriverPos] = useState<{ lat: number; lng: number; heading?: number } | null>(null);
  const [clientPos, setClientPos] = useState<{ lat: number; lng: number } | null>(null);
  const [stats, setStats] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [gpsNote, setGpsNote] = useState<string>('');

  // incident modal
  const [showIncident, setShowIncident] = useState(false);
  const [incType, setIncType] = useState('breakdown');
  const [incSeverity, setIncSeverity] = useState('low');
  const [incDesc, setIncDesc] = useState('');
  // Destination-hospital picker (transport phase) — parity with mobile NavigationScreen.
  const [showHospital, setShowHospital] = useState(false);
  const [hospitals, setHospitals] = useState<any[]>([]);
  const [recommended, setRecommended] = useState<any>(null);
  const [hospitalLoading, setHospitalLoading] = useState(false);
  const [destination, setDestination] = useState<{ lat: number; lng: number; name?: string } | null>(null);
  // Trip-completion report (optional vehicle issue) — parity with mobile TripCompleteScreen.
  const [showComplete, setShowComplete] = useState(false);
  const [vehicleIssue, setVehicleIssue] = useState('');
  // Live route polyline: ambulance → scene (then → hospital while transporting), parity
  // with mobile NavigationScreen. Re-fetched as the driver moves / the target switches.
  const [routePath, setRoutePath] = useState<{ lat: number; lng: number }[]>([]);
  const lastRouteFetch = useRef<{ lat: number; lng: number } | null>(null);

  const watchIdRef = useRef<number | null>(null);
  const assignmentStatusRef = useRef<string>('en_route');

  const ambulanceId = deployment?.ambulanceId ?? deployment?.ambulance_id;

  const loadDeployment = useCallback(async () => {
    try {
      const res = await apiClient.get('/deployment/my');
      setDeployment(res.data?.data?.deployment ?? null);
    } catch { setDeployment(null); }
  }, []);

  const loadAmbulances = useCallback(async () => {
    try {
      const res = await apiClient.get('/ambulances');
      setAmbulances(res.data?.data?.ambulances ?? []);
    } catch { /* background load; ignore */ }
  }, []);

  const loadStats = useCallback(async () => {
    try {
      const res = await apiClient.get('/reports/driver-earnings');
      const d = res.data?.data;
      setStats(Array.isArray(d) ? d[0] : d);
    } catch { /* background load; ignore */ }
  }, []);

  // Poll for the driver's active assignment
  const loadActive = useCallback(async () => {
    try {
      const res = await apiClient.get('/requests', { params: { limit: 20 } });
      const list: any[] = res.data?.data?.requests ?? [];
      const active = list.find(r => ACTIVE_REQUEST_STATUSES.includes(r.status));
      if (!active) { setActiveReq(null); setMyAssignment(null); return; }
      const detail = await apiClient.get(`/requests/${active.id}`);
      const req = detail.data?.data;
      setActiveReq(req);
      const mine = (req?.assignments ?? []).find((a: any) =>
        a.driverId === user?.id && !['declined', 'superseded', 'cancelled', 'completed'].includes(a.status));
      setMyAssignment(mine ?? null);
      assignmentStatusRef.current = driverStateFor(mine?.status ?? 'en_route');
    } catch { /* poll error; retried on next tick */ }
  }, [user?.id]);

  useEffect(() => { loadDeployment(); loadAmbulances(); loadStats(); loadActive(); }, [loadDeployment, loadAmbulances, loadStats, loadActive]);

  useEffect(() => {
    const id = setInterval(loadActive, 8000);
    return () => clearInterval(id);
  }, [loadActive]);

  // Live client position
  useEffect(() => {
    const handler = (d: any) => setClientPos({ lat: d.lat, lng: d.lng });
    websocketService.on('client_moved', handler);
    return () => websocketService.off('client_moved', handler);
  }, []);

  // Stream GPS from the browser while deployed
  useEffect(() => {
    if (watchIdRef.current != null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current); watchIdRef.current = null;
    }
    if (!ambulanceId) return;
    if (!geoSupported()) { setGpsNote(GEO_INSECURE_MSG); return; }
    setGpsNote('');
    watchIdRef.current = navigator.geolocation.watchPosition(
      async (pos) => {
        const { latitude, longitude, accuracy, speed, heading } = pos.coords;
        setDriverPos({ lat: latitude, lng: longitude, heading: heading ?? 0 });
        // Match the backend DISPLAY ceiling (GPS_DISPLAY_ACCURACY_MAX_M). A laptop/
        // desktop has no GPS chip and reports coarse Wi-Fi/IP accuracy (often
        // 500–5000 m); the old 150 m cut-off dropped EVERY such fix, so a web-deployed
        // driver broadcast nothing and never appeared on the map. Post the approximate
        // position instead — dispatch stays accurate via server-side staleness.
        if (accuracy != null && accuracy > GPS_DISPLAY_ACCURACY_MAX_M) {
          setGpsNote(`GPS accuracy ${Math.round(accuracy)}m — too coarse to broadcast (need <${GPS_DISPLAY_ACCURACY_MAX_M}m)`);
          return;
        }
        // Surface a soft note when the fix is coarse but still usable, so the driver
        // knows the pin is approximate rather than wondering why it's off.
        if (accuracy != null && accuracy > 150) {
          setGpsNote(`Approximate location (±${Math.round(accuracy)}m) — enable precise GPS for a tighter pin`);
        }
        setGpsNote('');
        try {
          await apiClient.post('/location/update', {
            ambulanceId,
            lat: latitude, lng: longitude,
            heading: Math.round(heading ?? 0),
            speed_kmh: Math.round(((speed ?? 0) * 3.6) * 10) / 10,
            accuracy_m: Math.round(accuracy ?? 10),
            ts: Math.floor(Date.now() / 1000),
            driver_state: assignmentStatusRef.current,
          });
        } catch { /* GPS post failed; next watch tick retries */ }
      },
      () => setGpsNote('Location permission denied — enable it to broadcast your position'),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 },
    );
    return () => { if (watchIdRef.current != null) { navigator.geolocation.clearWatch(watchIdRef.current); watchIdRef.current = null; } };
  }, [ambulanceId]);

  // Live route polyline: ambulance → scene (→ hospital once transporting). Re-fetched as
  // the driver moves >~150m or the target switches. Parity with mobile NavigationScreen.
  useEffect(() => {
    const st = myAssignment?.status;
    const target = destination
      ? { lat: destination.lat, lng: destination.lng }
      : (activeReq?.sceneLat != null ? { lat: Number(activeReq.sceneLat), lng: Number(activeReq.sceneLng) } : null);
    if (!driverPos || !target || !st || st === 'notified') { setRoutePath([]); return; }
    const last = lastRouteFetch.current;
    const moved = !last || Math.hypot(driverPos.lat - last.lat, driverPos.lng - last.lng) > 0.0015;
    if (!moved && routePath.length) return;
    lastRouteFetch.current = { lat: driverPos.lat, lng: driverPos.lng };
    let alive = true;
    apiClient.get('/location/directions', { params: { originLat: driverPos.lat, originLng: driverPos.lng, destLat: target.lat, destLng: target.lng } })
      .then((res) => {
        const d = res.data?.data;
        const encoded = d?.polyline ?? d?.encodedPolyline ?? d?.overviewPolyline;
        if (alive && encoded) setRoutePath([{ lat: driverPos.lat, lng: driverPos.lng }, ...decodePolyline(encoded), { lat: target.lat, lng: target.lng }]);
      })
      .catch(() => {});
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [driverPos?.lat, driverPos?.lng, destination?.lat, destination?.lng, activeReq?.sceneLat, activeReq?.sceneLng, myAssignment?.status]);

  const deploy = async () => {
    if (!selectedAmb) return showToast('Select an ambulance', 'error');
    setBusy(true);
    try {
      await apiClient.post('/deployment/deploy/self', { ambulanceId: parseInt(selectedAmb), deviceModel: 'web' });
      showToast('Deployed — you are now on shift', 'success');
      await loadDeployment();
    } catch (e: any) { showToast(e.response?.data?.error?.message || e.message || 'Deploy failed', 'error'); }
    finally { setBusy(false); }
  };

  const undeploy = async () => {
    setBusy(true);
    try {
      await apiClient.post('/deployment/undeploy', {});
      showToast('Shift ended', 'success');
      setDeployment(null);
    } catch (e: any) { showToast(e.response?.data?.error?.message || 'Undeploy failed', 'error'); }
    finally { setBusy(false); }
  };

  const accept = async () => {
    if (!activeReq) return;
    setBusy(true);
    try { await apiClient.patch(`/requests/${activeReq.id}/driver-accept`, {}); showToast('Assignment accepted', 'success'); await loadActive(); }
    catch (e: any) { showToast(e.response?.data?.error?.message || 'Failed', 'error'); }
    finally { setBusy(false); }
  };

  const decline = async () => {
    if (!activeReq) return;
    setBusy(true);
    try { await apiClient.patch(`/requests/${activeReq.id}/driver-decline`, { reason: 'Unavailable' }); showToast('Declined', 'success'); await loadActive(); }
    catch (e: any) { showToast(e.response?.data?.error?.message || 'Failed', 'error'); }
    finally { setBusy(false); }
  };

  const updateStatus = async (next: string) => {
    if (!activeReq) return;
    setBusy(true);
    try {
      await apiClient.patch(`/requests/${activeReq.id}/driver-status`, { status: next });
      showToast(`Status updated: ${next.replace('_', ' ')}`, 'success');
      if (next === 'completed') { setActiveReq(null); setMyAssignment(null); setDestination(null); loadStats(); }
      else {
        await loadActive();
        // Patient just boarded → choose the destination hospital (auto-recommended by
        // emergency type, or pick from the list). Mirrors mobile NavigationScreen so the
        // client tracking can show "transporting → [hospital]".
        if (next === 'on_board' && !destination) openHospitalPicker();
      }
    } catch (e: any) { showToast(e.response?.data?.error?.message || 'Failed', 'error'); }
    finally { setBusy(false); }
  };

  // Finalize the trip with an optional vehicle-issue report (mobile TripCompleteScreen).
  const completeTrip = async () => {
    if (!activeReq) return;
    setBusy(true);
    try {
      await apiClient.patch(`/requests/${activeReq.id}/driver-status`, { status: 'completed', vehicleIssues: vehicleIssue.trim() || undefined });
      showToast('Trip completed — great job!', 'success');
      setShowComplete(false); setVehicleIssue('');
      setActiveReq(null); setMyAssignment(null); setDestination(null);
      loadStats();
    } catch (e: any) { showToast(e.response?.data?.error?.message || 'Failed to complete trip', 'error'); }
    finally { setBusy(false); }
  };

  const openHospitalPicker = useCallback(async () => {
    if (!activeReq) return;
    setShowHospital(true); setHospitalLoading(true);
    try {
      const et = activeReq.emergencyType || 'general';
      const origin = driverPos || (activeReq.sceneLat ? { lat: Number(activeReq.sceneLat), lng: Number(activeReq.sceneLng) } : null);
      const q = origin ? `?emergencyType=${et}&lat=${origin.lat}&lng=${origin.lng}` : `?emergencyType=${et}`;
      const [rec, list] = await Promise.all([apiClient.get(`/hospitals/recommend${q}`), apiClient.get(`/hospitals${q}`)]);
      setRecommended(rec.data?.data?.hospital ?? null);
      setHospitals(list.data?.data?.hospitals ?? []);
    } catch { showToast('Could not load the hospital list — you can set it later.', 'error'); }
    finally { setHospitalLoading(false); }
  }, [activeReq, driverPos]);

  const chooseHospital = async (h: any) => {
    if (!activeReq) return;
    setBusy(true);
    try {
      await apiClient.patch(`/requests/${activeReq.id}/destination`, { hospitalTenantId: h.id });
      setDestination({ lat: Number(h.lat), lng: Number(h.lng), name: h.name });
      setShowHospital(false);
      showToast(`Destination set: ${h.name}`, 'success');
      await loadActive();
    } catch (e: any) { showToast(e.response?.data?.error?.message || 'Could not set destination', 'error'); }
    finally { setBusy(false); }
  };

  const submitIncident = async () => {
    if (incDesc.trim().length < 20) return showToast('Description must be at least 20 characters', 'error');
    setBusy(true);
    try {
      await apiClient.post('/incidents', {
        incident_type: incType, severity: incSeverity, description: incDesc.trim(),
        ambulance_id: ambulanceId, ...(activeReq ? { request_id: activeReq.id } : {}),
      });
      showToast('Incident reported', 'success');
      setShowIncident(false); setIncDesc('');
    } catch (e: any) { showToast(e.response?.data?.error?.message || 'Failed', 'error'); }
    finally { setBusy(false); }
  };

  // Map markers
  const ambMarkers: AmbulanceMarker[] = driverPos
    ? [{ id: ambulanceId || 0, plateNumber: deployment?.plateNumber || 'You', status: myAssignment?.status === 'on_scene' ? 'transporting' : 'en_route', lat: driverPos.lat, lng: driverPos.lng, heading: driverPos.heading }]
    : [];
  // The patient is drawn as a HUMAN figure (parity with the mobile NavigationScreen,
  // where the scene/patient is a person — never a generic map pin). Use the client's
  // live streamed position when we have it, otherwise the reported scene coordinate.
  const patientPos = clientPos
    ? { lat: clientPos.lat, lng: clientPos.lng }
    : (activeReq?.sceneLat != null ? { lat: Number(activeReq.sceneLat), lng: Number(activeReq.sceneLng) } : null);
  const clientMarkers: ClientMarker[] = patientPos ? [{ id: activeReq?.clientId || 0, lat: patientPos.lat, lng: patientPos.lng }] : [];
  const mapCenter = driverPos || patientPos || { lat: 2.7747, lng: 32.2989 };

  const assignmentStatus = myAssignment?.status;
  const isNotified = assignmentStatus === 'notified';
  const flowKey = assignmentStatus === 'accepted' ? 'en_route' : assignmentStatus;
  const flow = STATUS_FLOW[flowKey];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Driver Console</h1>
          <p className="text-gray-600 text-sm">Deploy, respond to dispatches, and update your trip status</p>
        </div>
        {ambulanceId && (
          <Button variant="secondary" onClick={() => setShowIncident(true)}>⚠ Report Incident</Button>
        )}
      </div>

      {/* Deployment + stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white rounded-lg shadow p-5 md:col-span-2">
          <h2 className="font-semibold text-gray-900 mb-3">Deployment</h2>
          {deployment ? (
            <div className="flex items-center justify-between flex-wrap gap-3">
              <div>
                <p className="text-lg font-bold text-gray-900">{deployment.plateNumber || `Ambulance #${ambulanceId}`}</p>
                <p className="text-sm text-green-600 font-medium">● On shift{deployment.model ? ` · ${deployment.model}` : ''}</p>
                {gpsNote && <p className="text-xs text-amber-600 mt-1">{gpsNote}</p>}
              </div>
              <Button variant="danger" onClick={undeploy} loading={busy}>End Shift</Button>
            </div>
          ) : (() => {
            // Only show ambulances this driver can actually deploy to: active, not in
            // maintenance, and NOT already deployed by another driver (current_driver_id
            // is cleared on undeploy, so a set value means it's in use). Showing
            // undeployable units made "Deploy Self" fail with a now-surfaced reason.
            const deployable = ambulances.filter((a: any) =>
              a.isActive !== false && a.status !== 'maintenance' && !a.currentDriverId);
            return deployable.length === 0 ? (
              <p className="text-sm text-gray-500">
                No ambulance is free to deploy to right now (all are in use or under maintenance).
                Ask your fleet manager to free or add one.
              </p>
            ) : (
              <div className="flex items-center gap-3 flex-wrap">
                <select value={selectedAmb} onChange={e => setSelectedAmb(e.target.value)} className="px-3 py-2 border border-gray-300 rounded-md text-sm min-w-[220px]">
                  <option value="">Select ambulance…</option>
                  {deployable.map((a: any) => (
                    <option key={a.id} value={a.id}>{a.plateNumber || `#${a.id}`} {a.model ? `(${a.model})` : ''} — {a.status}</option>
                  ))}
                </select>
                <Button variant="primary" onClick={deploy} loading={busy}>Deploy Self</Button>
              </div>
            );
          })()}
        </div>
        <div className="bg-white rounded-lg shadow p-5">
          <h2 className="font-semibold text-gray-900 mb-3">My Performance</h2>
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Trips" value={stats?.totalTrips ?? stats?.total_trips ?? 0} />
            <Stat label="Completed" value={stats?.completedTrips ?? stats?.completed_trips ?? 0} />
            <Stat label="Est. Earnings" value={`${(Number(stats?.estimatedEarnings ?? stats?.estimated_earnings ?? 0)).toLocaleString()} UGX`} span />
          </div>
        </div>
      </div>

      {/* Active assignment */}
      <div className="bg-white rounded-lg shadow p-5">
        <h2 className="font-semibold text-gray-900 mb-3">Active Assignment</h2>
        {!activeReq || !myAssignment ? (
          <p className="text-gray-500 text-sm">No active assignment. You'll see new dispatches here once assigned.</p>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-3 py-1 rounded-full text-xs font-semibold bg-red-100 text-red-700 capitalize">
                  {activeReq.emergencyType || activeReq.requestType?.replace('_', ' ') || 'Emergency'}
                </span>
                <span className="px-3 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-700 capitalize">{assignmentStatus?.replace('_', ' ')}</span>
              </div>
              <p className="text-sm text-gray-700">Request #{activeReq.id} · {activeReq.clientName || 'Client'}</p>
              {activeReq.sceneAddress && <p className="text-sm text-gray-500 mt-1">📍 {activeReq.sceneAddress}</p>}
              <div className="flex gap-6 mt-3">
                {myAssignment.roadDistKm != null && <div><p className="text-xs text-gray-500">Road distance</p><p className="text-lg font-bold text-gray-900">{Number(myAssignment.roadDistKm).toFixed(1)} km</p></div>}
                {myAssignment.roadDurationS != null && <div><p className="text-xs text-gray-500">ETA</p><p className="text-lg font-bold text-blue-600">~{Math.round(myAssignment.roadDurationS / 60)} min</p></div>}
              </div>
              {activeReq.clientPhone && !isNotified && (
                <a href={`tel:${activeReq.clientPhone}`} className="inline-block mt-3 px-3 py-1.5 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-sm font-bold">📞 Call Patient</a>
              )}
              {destination && <p className="text-sm text-green-700 font-medium mt-2">🏥 Transporting to {destination.name}</p>}

              <div className="mt-4 flex gap-3 flex-wrap">
                {isNotified ? (
                  <>
                    <Button variant="primary" onClick={accept} loading={busy}>Accept</Button>
                    <Button variant="danger" onClick={decline} loading={busy}>Decline</Button>
                  </>
                ) : flow ? (
                  <Button variant="primary" onClick={() => flow.next === 'completed' ? setShowComplete(true) : updateStatus(flow.next)} loading={busy}>{flow.label}</Button>
                ) : null}
                {/* Destination-hospital picker, available once the patient is on board. */}
                {(assignmentStatus === 'on_board' || assignmentStatus === 'transporting') && (
                  <Button variant="secondary" onClick={openHospitalPicker} loading={busy}>🏥 {destination ? 'Change' : 'Choose'} destination hospital</Button>
                )}
              </div>
            </div>
            <div className="h-72 rounded-lg overflow-hidden">
              <MapComponent ambulances={ambMarkers} clients={clientMarkers} center={mapCenter} zoom={14} hospital={destination} routePath={routePath} />
            </div>
          </div>
        )}
      </div>

      <Modal isOpen={showComplete} onClose={() => setShowComplete(false)} title="Trip Completed!" size="sm">
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <span className="text-3xl">✅</span>
            <p className="text-sm text-gray-600">Mark the trip as completed. Optionally report any vehicle issue before you finish.</p>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Vehicle Issue Report <span className="text-gray-400 font-normal">(optional)</span></label>
            <textarea value={vehicleIssue} onChange={e => setVehicleIssue(e.target.value)} rows={3} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" placeholder="Any mechanical or equipment issues encountered…" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowComplete(false)}>Cancel</Button>
            <Button variant="primary" onClick={completeTrip} loading={busy}>Confirm Trip Completion</Button>
          </div>
        </div>
      </Modal>

      <Modal isOpen={showHospital} onClose={() => setShowHospital(false)} title="Where to take the patient?" size="md">
        <p className="text-sm text-gray-500 mb-3">Recommended by emergency type, or pick another receiving hospital. The client and admins are notified of the destination.</p>
        {hospitalLoading ? (
          <p className="text-sm text-gray-400 py-6 text-center animate-pulse">Loading hospitals…</p>
        ) : (
          <div className="space-y-2 max-h-[360px] overflow-y-auto">
            {recommended && (
              <button onClick={() => chooseHospital(recommended)} disabled={busy}
                className="w-full text-left p-3 rounded-lg border-2 border-green-400 bg-green-50 hover:bg-green-100 disabled:opacity-60">
                <span className="text-xs font-bold text-green-700">★ RECOMMENDED</span>
                <p className="font-semibold text-gray-900">{recommended.name}</p>
                <p className="text-xs text-gray-500">{recommended.canTreat ? 'Can treat this case' : 'General'}{recommended.distanceKm != null ? ` · ${Number(recommended.distanceKm).toFixed(1)} km` : ''}</p>
              </button>
            )}
            {hospitals.filter((h) => !recommended || h.id !== recommended.id).map((h) => (
              <button key={h.id} onClick={() => chooseHospital(h)} disabled={busy}
                className="w-full text-left p-3 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 disabled:opacity-60">
                <p className="font-medium text-gray-900">{h.name}</p>
                <p className="text-xs text-gray-500">{h.canTreat ? 'Can treat this case' : 'General'}{h.distanceKm != null ? ` · ${Number(h.distanceKm).toFixed(1)} km` : ''}</p>
              </button>
            ))}
            {hospitals.length === 0 && !recommended && <p className="text-sm text-gray-400 py-4 text-center">No receiving hospitals found.</p>}
          </div>
        )}
        <div className="flex justify-end mt-4">
          <Button variant="secondary" onClick={() => setShowHospital(false)}>Set later</Button>
        </div>
      </Modal>

      <Modal isOpen={showIncident} onClose={() => setShowIncident(false)} title="Report Incident" size="sm">
        <div className="space-y-3">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
            <select value={incType} onChange={e => setIncType(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm">
              {['accident', 'breakdown', 'medical', 'other'].map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Severity</label>
            <select value={incSeverity} onChange={e => setIncSeverity(e.target.value)} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm">
              {['low', 'medium', 'high', 'critical'].map(s => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Description (min 20 chars)</label>
            <textarea value={incDesc} onChange={e => setIncDesc(e.target.value)} rows={3} className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm" placeholder="Describe what happened…" />
          </div>
          <div className="flex justify-end gap-3">
            <Button variant="secondary" onClick={() => setShowIncident(false)}>Cancel</Button>
            <Button variant="primary" onClick={submitIncident} loading={busy}>Submit</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

const Stat: React.FC<{ label: string; value: any; span?: boolean }> = ({ label, value, span }) => (
  <div className={`bg-gray-50 rounded-lg p-3 ${span ? 'col-span-2' : ''}`}>
    <p className="text-xs text-gray-500">{label}</p>
    <p className="text-lg font-bold text-gray-900">{value}</p>
  </div>
);

export default DriverConsolePage;
