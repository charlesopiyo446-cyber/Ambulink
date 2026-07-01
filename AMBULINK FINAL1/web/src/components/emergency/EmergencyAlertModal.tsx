/**
 * EmergencyAlertModal — prioritized APPROVAL QUEUE (web).
 *
 * The backend fans every new emergency out over WebSocket to:
 *   • the assigned driver   → 'emergency_dispatch'
 *   • that tenant's admins   → 'emergency_admin_alert'
 *
 * Under concurrent load an admin can have several emergencies awaiting an APPROVE
 * RELEASE decision at once. Rather than stacking N full-screen sirens (which makes
 * the 60 s window impossible to meet), this renders ONE prioritized queue: the most
 * urgent item (soonest 60 s deadline = oldest) is the active card with the live map +
 * Approve/Decline + countdown; the rest are listed compactly and one tap brings any
 * to the front. Every admin still sees every request (max redundancy); the first to
 * approve any item clears it for all via the existing `approval_closed` fan-out — no
 * admin is ever removed from a request. Drivers keep the single-item flow.
 */
import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { websocketService } from '@/services/websocketService';
import apiClient from '@/services/apiClient';
import MapComponent, { AmbulanceMarker, ClientMarker } from '@/components/data/MapComponent';
import { startAlarm, stopAlarm } from '@/utils/alarm';
import { showToast } from '@/components/ui/Toast';
import { num, isValidCoord } from '@/utils/coords';

// 60 s = the server's per-driver / admin-approval emergency window.
const WINDOW_MS = 60000;
const ADMIN_ROLES = ['hospital_admin', 'hospital_sysadmin'];

interface LatLng { lat: number; lng: number }
interface QueueItem { requestId: number; requiresApproval: boolean; deadline: number; addedAt?: number }

const EmergencyAlertModal: React.FC = () => {
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const role = user?.role || '';
  const isAdmin = ADMIN_ROLES.includes(role);
  const isDriver = role === 'driver';

  const [queue, setQueue] = useState<QueueItem[]>([]);
  const [request, setRequest] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);
  const [ambulancePos, setAmbulancePos] = useState<(LatLng & { heading?: number; speed?: number; status?: string }) | null>(null);
  const [clientPos, setClientPos] = useState<LatLng | null>(null);
  const [nowTick, setNowTick] = useState(Date.now());
  const [showDecline, setShowDecline] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  // UC-HA7: patient medical profile (admin only; the server audit-logs each access).
  const [medical, setMedical] = useState<any | null>(null);
  const [medicalLoading, setMedicalLoading] = useState(false);

  const active = queue[0] ?? null;
  const requestId = active?.requestId ?? null;

  // ── Queue helpers (deduped, sorted by soonest deadline = most urgent first) ──
  const addToQueue = useCallback((item: QueueItem) => {
    const stamped = { addedAt: Date.now(), ...item };
    setQueue((q) => {
      if (q.some((x) => x.requestId === item.requestId)) {
        // keep the original addedAt on update (so the reconcile grace isn't reset)
        return q.map((x) => (x.requestId === item.requestId ? { ...x, ...item } : x)).sort((a, b) => a.deadline - b.deadline);
      }
      return [...q, stamped].sort((a, b) => a.deadline - b.deadline);
    });
    startAlarm();
  }, []);

  const removeFromQueue = useCallback((id: number) => {
    setQueue((q) => {
      const next = q.filter((x) => x.requestId !== id);
      if (next.length === 0) stopAlarm();
      return next;
    });
    // reset per-item view state when the active item changes
    setShowDecline(false);
    setRequest(null);
    setAmbulancePos(null);
    setClientPos(null);
  }, []);

  const bringToFront = (id: number) =>
    setQueue((q) => [...q].sort((a, b) => (a.requestId === id ? -1 : b.requestId === id ? 1 : a.deadline - b.deadline)));

  // ── Open on incoming emergency (role-scoped) ────────────────────────────────
  useEffect(() => {
    if (!isAdmin && !isDriver) return; // clients / analysts never get the interrupt
    const open = (d: any) => {
      const id = Number(d?.requestId);
      if (!id) return;
      addToQueue({ requestId: id, requiresApproval: !!d?.requiresApproval, deadline: Date.now() + WINDOW_MS });
    };
    if (isAdmin) websocketService.on('emergency_admin_alert', open);
    if (isDriver) websocketService.on('emergency_dispatch', open);
    return () => {
      if (isAdmin) websocketService.off('emergency_admin_alert', open);
      if (isDriver) websocketService.off('emergency_dispatch', open);
    };
  }, [isAdmin, isDriver, addToQueue]);

  // ── Seed/refresh the queue from the server (admins) so approvals that fired
  //    before the page opened — or while it was on another tab — still show, and
  //    deadlines stay accurate from each item's real wait time. Every 8 s. ───────
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    const pull = async () => {
      try {
        const res = await apiClient.get('/requests/approvals/pending');
        const rows: any[] = res.data?.data?.approvals ?? [];
        if (!alive) return;
        rows.forEach((r) => {
          const waited = Number(r.waitedSeconds) || 0;
          addToQueue({
            requestId: Number(r.requestId),
            requiresApproval: true,
            deadline: Date.now() + Math.max(0, WINDOW_MS - waited * 1000),
          });
        });
        // RECONCILE: the server's pending list is authoritative — an item that is no
        // longer there has been approved by someone, escalated to another unit, or
        // cancelled, so it can NO LONGER be approved. Drop it (with a 12 s grace for a
        // brand-new WS alert that the poll hasn't caught up to yet) so the admin is
        // never left clicking "Approve" on a dead request → 404. This is the core fix
        // for "approval failing": previously stale items lingered until their 60 s
        // deadline and every approve attempt errored.
        const serverIds = new Set(rows.map((r) => Number(r.requestId)));
        setQueue((q) => {
          const now = Date.now();
          const next = q.filter((x) => serverIds.has(x.requestId) || now - (x.addedAt ?? 0) < 12000);
          if (next.length === 0) stopAlarm();
          return next;
        });
      } catch { /* ignore */ }
    };
    pull();
    const t = setInterval(pull, 8000);
    return () => { alive = false; clearInterval(t); };
  }, [isAdmin, addToQueue]);

  // ── Driver reseed: a dispatch can be MISSED (the page was reloaded, the WS had
  //    reconnected, or the tab was closed when emergency_dispatch fired). Admins
  //    recover via the pending-approvals poll above; drivers had NO recovery on web,
  //    so a missed dispatch never re-opened the popup. Mobile recovers because the
  //    FCM push re-surfaces the dispatch. Here we poll the driver's own requests for
  //    an assignment still awaiting confirmation ('notified') and re-open the popup —
  //    and drop a stale one once it's been accepted / escalated / cancelled. Every 8 s.
  useEffect(() => {
    if (!isDriver) return;
    let alive = true;
    const pull = async () => {
      try {
        const res = await apiClient.get('/requests', { params: { limit: 20 } });
        const list: any[] = res.data?.data?.requests ?? [];
        let pendingId: number | null = null;
        for (const r of list) {
          if (!['pending', 'partially_accepted', 'accepted', 'in_progress', 'transporting'].includes(r.status)) continue;
          const detail = await apiClient.get(`/requests/${r.id}`);
          const mine = (detail.data?.data?.assignments ?? []).find(
            (a: any) => Number(a.driverId) === Number(user?.id) && a.status === 'notified');
          if (mine) { pendingId = Number(r.id); break; }
        }
        if (!alive) return;
        if (pendingId) {
          addToQueue({ requestId: pendingId, requiresApproval: false, deadline: Date.now() + WINDOW_MS });
        } else {
          // Nothing awaiting confirmation → drop any stale driver popup (with a 12 s
          // grace so a brand-new WS alert the poll hasn't caught up to isn't killed).
          setQueue((q) => {
            const now = Date.now();
            const next = q.filter((x) => now - (x.addedAt ?? 0) < 12000);
            if (next.length === 0) stopAlarm();
            return next;
          });
        }
      } catch { /* ignore */ }
    };
    pull();
    const t = setInterval(pull, 8000);
    return () => { alive = false; clearInterval(t); };
  }, [isDriver, user?.id, addToQueue]);

  // ── First-admin-wins: another admin approved (or request cancelled) → drop it ─
  useEffect(() => {
    if (!isAdmin) return;
    const onClosed = (d: any) => {
      const id = Number(d?.requestId);
      if (!id) return;
      const leadId = Number(d?.leadAdminId);
      if (leadId && user?.id && leadId === Number(user.id)) return; // we are the Lead — keep
      removeFromQueue(id);
    };
    websocketService.on('approval_closed', onClosed);
    return () => websocketService.off('approval_closed', onClosed);
  }, [isAdmin, user?.id, removeFromQueue]);

  // ── 1 s tick → live countdown + auto-drop items whose 60 s window elapsed ─────
  useEffect(() => {
    if (queue.length === 0) return;
    const t = setInterval(() => {
      const t0 = Date.now();
      setNowTick(t0);
      setQueue((q) => {
        const next = q.filter((x) => x.deadline > t0);
        if (next.length === 0) stopAlarm();
        return next;
      });
    }, 1000);
    return () => clearInterval(t);
  }, [queue.length]);

  // ── Load detail for the ACTIVE item ─────────────────────────────────────────
  useEffect(() => {
    if (!requestId) { setRequest(null); return; }
    setMedical(null); setShowDecline(false); // reset per-request UI when switching items
    let alive = true;
    apiClient.get(`/requests/${requestId}`)
      .then((res) => { if (alive) setRequest(res.data?.data ?? null); })
      .catch(() => {});
    return () => { alive = false; };
  }, [requestId]);

  // UC-HA7 — reveal the patient's medical profile (admin only; server audit-logs it).
  const openMedical = useCallback(async () => {
    if (!requestId || medical) return;
    setMedicalLoading(true);
    try {
      const res = await apiClient.get(`/requests/${requestId}/client-medical`);
      setMedical(res.data?.data ?? {});
    } catch (e: any) {
      showToast(e?.message || 'Could not load patient medical data', 'error');
    } finally { setMedicalLoading(false); }
  }, [requestId, medical]);

  const assignment = request?.assignments?.[0];
  const ambId: number | undefined = assignment?.ambulanceId ?? request?.ambulanceId;

  // ── Seed ambulance marker from Redis, then follow live ──────────────────────
  useEffect(() => {
    if (!requestId || !ambId) return;
    apiClient.get('/location/fleet').then((res) => {
      const found = (res.data?.data ?? []).find((a: any) => Number(a.ambulanceId ?? a.ambulance_id) === ambId);
      if (found && isValidCoord(found.lat, found.lng)) {
        setAmbulancePos({ lat: num(found.lat), lng: num(found.lng), heading: num(found.heading, 0), speed: num(found.speedKmh ?? found.speed, 0), status: found.status || 'en_route' });
      }
    }).catch(() => {});
    const onAmb = (d: any) => {
      if (Number(d.ambulanceId ?? d.ambulance_id) !== ambId) return;
      if (!isValidCoord(d.lat, d.lng)) return;
      setAmbulancePos((p) => ({ lat: num(d.lat), lng: num(d.lng), heading: num(d.heading, p?.heading ?? 0), speed: num(d.speedKmh ?? d.speed, p?.speed ?? 0), status: d.status || p?.status || 'en_route' }));
    };
    websocketService.on('ambulance_moved', onAmb);
    return () => websocketService.off('ambulance_moved', onAmb);
  }, [requestId, ambId]);

  // ── Follow live client position ─────────────────────────────────────────────
  useEffect(() => {
    const clientId = request?.clientId;
    if (!clientId) return;
    const onClient = (d: any) => {
      if (Number(d.clientId ?? d.client_id) !== Number(clientId)) return;
      if (isValidCoord(d.lat, d.lng)) setClientPos({ lat: num(d.lat), lng: num(d.lng) });
    };
    websocketService.on('client_moved', onClient);
    return () => websocketService.off('client_moved', onClient);
  }, [request?.clientId]);

  const handleAccept = async () => {
    if (!requestId) return;
    setLoading(true);
    try {
      await apiClient.patch(`/requests/${requestId}/${isDriver ? 'driver-accept' : 'accept'}`, {});
      if (isDriver) {
        showToast('Accepted — opening navigation', 'success');
        const id = requestId;
        removeFromQueue(id);
        navigate('/driver');
        return;
      }
      showToast(`Approved release${queue.length > 1 ? ' — next pending shown' : ''}`, 'success');
      removeFromQueue(requestId); // advance to next pending approval
    } catch (e: any) {
      // apiClient wraps the backend `{error:{code,message}}` onto e.code / e.message /
      // e.response — so read THOSE (reading e.response.data.message was always
      // undefined → every failure showed a generic "Failed to approve" and hid the
      // real reason, e.g. the request escalated out of approval).
      const code = e?.code ?? e?.response?.data?.error?.code;
      const status = e?.response?.status;
      if (code === 'ALREADY_APPROVED') {
        showToast('Already approved by another admin.', 'info');
        removeFromQueue(requestId);
      } else if (status === 404) {
        // No longer approvable (escalated to another unit / cancelled / already filled)
        // → drop it from the queue and advance, instead of letting the admin keep failing.
        showToast('This emergency already escalated or was handled — moving on.', 'info');
        removeFromQueue(requestId);
      } else {
        showToast(e?.message || 'Failed to approve', 'error');
      }
    } finally { setLoading(false); }
  };

  const handleDecline = async () => {
    if (!requestId) return;
    setLoading(true);
    try {
      await apiClient.patch(`/requests/${requestId}/${isDriver ? 'driver-decline' : 'decline'}`, { reason: declineReason.trim() || undefined });
      showToast('Declined', 'success');
      setDeclineReason('');
      removeFromQueue(requestId);
    } catch (e: any) {
      if (e?.response?.status === 404) { showToast('This emergency already escalated or was handled — moving on.', 'info'); removeFromQueue(requestId); }
      else showToast(e?.message || 'Failed to decline', 'error');
    } finally { setLoading(false); }
  };

  if (!requestId) return null;

  // ── Map data (coerced) ──────────────────────────────────────────────────────
  const sceneLat = clientPos ? clientPos.lat : num(request?.sceneLat, NaN);
  const sceneLng = clientPos ? clientPos.lng : num(request?.sceneLng, NaN);
  const hasScene = isValidCoord(sceneLat, sceneLng);
  const clients: ClientMarker[] = hasScene ? [{ id: Number(request?.clientId) || 0, lat: sceneLat, lng: sceneLng }] : [];
  const ambulances: AmbulanceMarker[] = ambulancePos
    ? [{ id: ambId || 0, plateNumber: assignment?.plateNumber || 'Unit', model: assignment?.model, status: ambulancePos.status || 'en_route', lat: ambulancePos.lat, lng: ambulancePos.lng, heading: ambulancePos.heading, speed: ambulancePos.speed }]
    : [];
  const routePath = ambulancePos && hasScene ? [{ lat: ambulancePos.lat, lng: ambulancePos.lng }, { lat: sceneLat, lng: sceneLng }] : [];
  const center = hasScene ? { lat: sceneLat, lng: sceneLng } : (ambulancePos ?? undefined);

  const roadKm = assignment?.roadDistKm;
  const dist = roadKm ?? assignment?.haversineDistKm ?? request?.distanceKm;
  const secondsLeft = Math.max(0, Math.ceil(((active?.deadline ?? nowTick) - nowTick) / 1000));
  const mm = String(Math.floor(secondsLeft / 60)).padStart(1, '0');
  const ss = String(secondsLeft % 60).padStart(2, '0');

  return (
    <div className="fixed inset-0 z-[9999] bg-black/40 flex items-center justify-center p-2 sm:p-4">
      <div className="relative w-full max-w-3xl h-[90vh] bg-white rounded-xl overflow-hidden shadow-2xl flex flex-col">
        {/* Queue strip — shows other pending approvals; click to bring one to front */}
        {queue.length > 1 && (
          <div className="bg-gray-900 text-white px-3 py-2 flex items-center gap-2 overflow-x-auto">
            <span className="text-xs font-bold text-amber-300 whitespace-nowrap">{queue.length} pending — clear before 60s:</span>
            {queue.map((q, i) => {
              const left = Math.max(0, Math.ceil((q.deadline - nowTick) / 1000));
              return (
                <button key={q.requestId} onClick={() => bringToFront(q.requestId)}
                  className={`text-xs px-2 py-1 rounded whitespace-nowrap ${i === 0 ? 'bg-red-600' : 'bg-gray-700 hover:bg-gray-600'}`}>
                  #{q.requestId} · {left}s
                </button>
              );
            })}
          </div>
        )}

        {/* Live map */}
        <div className="relative flex-1 min-h-[50%]">
          {hasScene || ambulancePos ? (
            <MapComponent ambulances={ambulances} clients={clients} routePath={routePath} center={center} zoom={13} />
          ) : (
            <div className="w-full h-full flex items-center justify-center bg-gray-100 text-gray-400 text-sm">Loading map…</div>
          )}
          <div className="absolute top-3 left-0 right-0 flex justify-center pointer-events-none">
            <span className={`px-4 py-1.5 rounded-full text-white text-sm font-bold shadow-lg ${secondsLeft <= 15 ? 'bg-red-700 animate-pulse' : 'bg-red-600'}`}>
              🚨 EMERGENCY #{requestId} · respond in {mm}:{ss}
            </span>
          </div>
        </div>

        {/* Detail + actions */}
        <div className="p-4 sm:p-5 border-t bg-white">
          <div className="text-center mb-3">
            <div className="text-2xl font-extrabold text-red-600 capitalize">{request?.emergencyType || 'Emergency'}</div>
            {dist != null && (
              <div className="text-gray-500 text-sm mt-0.5">
                {Number(dist).toFixed(1)} km {roadKm != null ? 'by road' : 'away'}
                {/* ETA to scene — helps the admin judge how fast help reaches the patient */}
                {assignment?.roadDurationS ? <span className="text-blue-600 font-semibold"> · ETA ~{Math.round(Number(assignment.roadDurationS) / 60)} min to scene</span> : ''}
              </div>
            )}
            <div className="mt-1 text-sm text-gray-700 space-y-0.5">
              {request?.clientName && <div><span className="font-semibold">Patient:</span> {String(request.clientName).split(' ')[0]}</div>}
              {hasScene && <div><span className="font-semibold">Location:</span> {sceneLat.toFixed(4)}, {sceneLng.toFixed(4)}</div>}
              {assignment?.plateNumber && <div><span className="font-semibold">Ambulance:</span> {assignment.plateNumber}{assignment.model ? ` · ${assignment.model}` : ''}</div>}
              {request?.notes && <div className="italic text-gray-500 line-clamp-2">“{request.notes}”</div>}
              {/* Multi-unit request — show how many of the needed ambulances are filled
                  (parity with the mobile admin alert "N/M units filled"). */}
              {request?.ambulancesNeeded > 1 && (
                <div className="text-blue-700 font-semibold">{request.slotsFilled ?? 0}/{request.ambulancesNeeded} units filled</div>
              )}
            </div>
            {/* UC-HA7: patient medical profile — admin only, audit-logged on the server. */}
            {isAdmin && (
              <div className="mt-2">
                {!medical ? (
                  <button onClick={openMedical} disabled={medicalLoading}
                    className="text-sm font-semibold text-blue-700 hover:text-blue-900 disabled:opacity-60">
                    🩺 {medicalLoading ? 'Loading…' : 'View Patient Medical'}
                  </button>
                ) : (
                  <div className="text-left text-xs bg-blue-50 border border-blue-100 rounded-lg p-3 space-y-0.5">
                    <p className="font-bold text-blue-800 mb-1">Patient Medical</p>
                    {medical.fullName && <div><span className="font-semibold">Name:</span> {medical.fullName}</div>}
                    {medical.phone && <div><span className="font-semibold">Phone:</span> <a href={`tel:${medical.phone}`} className="text-blue-700 underline">{medical.phone}</a></div>}
                    {(medical.age != null || medical.sex) && <div><span className="font-semibold">Age/Sex:</span> {medical.age ?? '—'}{medical.sex ? ` · ${medical.sex}` : ''}</div>}
                    {medical.bloodGroup && <div><span className="font-semibold">Blood group:</span> {medical.bloodGroup}</div>}
                    {medical.allergies && <div><span className="font-semibold">Allergies:</span> {medical.allergies}</div>}
                    {medical.chronicConditions && <div><span className="font-semibold">Chronic conditions:</span> {medical.chronicConditions}</div>}
                    {(medical.emergencyContactName || medical.emergencyContactPhone) && (
                      <div><span className="font-semibold">Emergency contact:</span> {medical.emergencyContactName || ''} {medical.emergencyContactPhone || ''}</div>
                    )}
                    {!medical.bloodGroup && !medical.allergies && !medical.chronicConditions && medical.age == null && !medical.emergencyContactName && (
                      <div className="text-gray-500">No medical profile on file for this patient.</div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {showDecline ? (
            <div>
              <textarea value={declineReason} onChange={(e) => setDeclineReason(e.target.value)} placeholder="Reason for declining (optional)…" rows={2} className="w-full border rounded-lg p-2 text-sm mb-2" />
              <div className="flex gap-3">
                <button onClick={handleDecline} disabled={loading} className="flex-1 h-11 rounded-lg bg-red-600 hover:bg-red-700 text-white font-bold disabled:opacity-60">{loading ? 'Declining…' : 'Confirm Decline'}</button>
                <button onClick={() => setShowDecline(false)} className="flex-1 h-11 rounded-lg bg-gray-200 hover:bg-gray-300 text-gray-800 font-bold">Back</button>
              </div>
            </div>
          ) : (
            <div>
              <div className="flex flex-col sm:flex-row gap-3">
                <button onClick={handleAccept} disabled={loading} className="flex-1 h-12 rounded-lg bg-green-600 hover:bg-green-700 text-white font-bold disabled:opacity-60">
                  {loading
                    ? (isAdmin ? 'Approving…' : 'Accepting…')
                    : isDriver ? 'Confirm Going to Scene' : 'Approve Ambulance Release'}
                </button>
                {/* A driver CANNOT decline an approved emergency dispatch — no Decline
                    button for drivers. If not confirmed within 60s the backend auto-escalates
                    (same-tenant next-nearest with no re-approval, or a fresh approval request
                    to a different tenant's admins). Admins keep Decline. */}
                {isAdmin && (
                  <button onClick={() => setShowDecline(true)} disabled={loading} className="flex-1 h-12 rounded-lg bg-red-500 hover:bg-red-600 text-white font-bold disabled:opacity-60">Decline</button>
                )}
              </div>
              {isDriver && (
                <p className="text-center text-xs text-gray-500 mt-2">Can’t respond? The request auto-transfers to the next nearest ambulance when the timer ends.</p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default EmergencyAlertModal;
