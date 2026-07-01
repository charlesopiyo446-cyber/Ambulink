import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useRequestStore } from '@/stores/requestStore';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { formatDate, formatDistance, formatDuration } from '@/utils/formatters';
import { num } from '@/utils/coords';
import apiClient from '@/services/apiClient';
import MapComponent, { RequestMarker, AmbulanceMarker, ClientMarker } from '@/components/data/MapComponent';
import { websocketService } from '@/services/websocketService';
import { useFleetStore } from '@/stores/fleetStore';
import { useAuthStore } from '@/stores/authStore';

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  in_progress: 'bg-blue-100 text-blue-800',
  transporting: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
  cancelled_admin: 'bg-red-100 text-red-800',
  failed: 'bg-gray-100 text-gray-800',
};

const ACTIVE_STATUSES = ['in_progress', 'partially_accepted', 'transporting'];

const RequestDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { selectedRequest, loading, fetchRequestById } = useRequestStore();
  const { livePositions, clientPositions } = useFleetStore();
  const { user } = useAuthStore();
  // UC-HA7: patient medical data (admin/sysadmin only; access is audit-logged server-side)
  const [medical, setMedical] = useState<any>(null);
  const [medicalLoading, setMedicalLoading] = useState(false);
  const [showAcceptModal, setShowAcceptModal] = useState(false);
  const [showCancelModal, setShowCancelModal] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [availableAmbulances, setAvailableAmbulances] = useState<any[]>([]);
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState('');
  const [acting, setActing] = useState(false);
  const [liveAmbulanceData, setLiveAmbulanceData] = useState<Record<number, { lat: number; lng: number; speed?: number; heading?: number }>>({});

  useEffect(() => {
    if (id) fetchRequestById(parseInt(id));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    apiClient.get('/ambulances/available').then(res => {
      setAvailableAmbulances(res.data.data || []);
    }).catch(() => {});
  }, []);

  // Subscribe to live ambulance positions for active trips
  const handleLocationUpdate = useCallback((data: any) => {
    const ambId = data.ambulanceId ?? data.ambulance_id;
    if (ambId) {
      setLiveAmbulanceData(prev => ({
        ...prev,
        [ambId]: { lat: data.lat, lng: data.lng, speed: data.speed_kmh, heading: data.heading },
      }));
    }
  }, []);

  useEffect(() => {
    websocketService.on('location_update', handleLocationUpdate);
    return () => websocketService.off('location_update', handleLocationUpdate);
  }, [handleLocationUpdate]);

  const handleAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    setActing(true);
    try {
      const body: any = {};
      if (selectedAmbulanceId) {
        const selected = availableAmbulances.find((a: any) => String(a.id) === selectedAmbulanceId);
        body.ambulanceId = parseInt(selectedAmbulanceId);
        if (selected?.currentDriverId) body.driverId = selected.currentDriverId;
      }
      await apiClient.patch(`/requests/${id}/accept`, body);
      showToast('Request accepted and dispatched', 'success');
      setShowAcceptModal(false);
      fetchRequestById(parseInt(id!));
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to accept request', 'error');
    } finally {
      setActing(false);
    }
  };

  const handleCancel = async (e: React.FormEvent) => {
    e.preventDefault();
    setActing(true);
    try {
      await apiClient.patch(`/requests/${id}/cancel`, { reason: cancelReason });
      showToast('Request cancelled', 'success');
      setShowCancelModal(false);
      fetchRequestById(parseInt(id!));
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to cancel request', 'error');
    } finally {
      setActing(false);
    }
  };

  const fetchMedical = async () => {
    setMedicalLoading(true);
    try {
      const res = await apiClient.get(`/requests/${id}/client-medical`);
      setMedical(res.data?.data ?? null);
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Medical data unavailable', 'error');
    } finally {
      setMedicalLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto" />
          <p className="mt-4 text-gray-600">Loading request...</p>
        </div>
      </div>
    );
  }

  if (!selectedRequest) {
    return (
      <div className="text-center py-12">
        <p className="text-gray-500 mb-4">Request not found</p>
        <Button onClick={() => navigate('/requests')}>Back to Requests</Button>
      </div>
    );
  }

  const req = selectedRequest as any;
  const assignment = req.assignments?.[0]; // first assignment has timestamps
  const badgeClass = STATUS_BADGE[req.status] || 'bg-gray-100 text-gray-800';
  const mapRequests: RequestMarker[] = req.sceneLat && req.sceneLng
    ? [{ id: req.id, lat: Number(req.sceneLat), lng: Number(req.sceneLng), type: req.emergencyType }]
    : [];
  const isPending = req.status === 'pending';
  const canCancel = !['completed', 'cancelled', 'cancelled_admin', 'failed'].includes(req.status);
  const isActive = ACTIVE_STATUSES.includes(req.status);

  // Build ambulance markers for active trips
  const liveAmbMarkers: AmbulanceMarker[] = (req.assignments ?? []).map((a: any) => {
    const pos = liveAmbulanceData[a.ambulanceId] ?? (livePositions[a.ambulanceId]
      ? { lat: livePositions[a.ambulanceId].lat, lng: livePositions[a.ambulanceId].lng,
          speed: livePositions[a.ambulanceId].speed, heading: livePositions[a.ambulanceId].heading }
      : null);
    if (!pos) return null;
    return {
      id: a.ambulanceId,
      plateNumber: a.plateNumber ?? `#${a.ambulanceId}`,
      status: a.status === 'accepted' ? 'en_route' : (a.status || 'en_route'),
      lat: pos.lat, lng: pos.lng, speed: pos.speed, heading: pos.heading,
    } as AmbulanceMarker;
  }).filter(Boolean) as AmbulanceMarker[];

  const mapCenter = liveAmbMarkers.length > 0
    ? { lat: liveAmbMarkers[0].lat, lng: liveAmbMarkers[0].lng }
    : (req.sceneLat ? { lat: Number(req.sceneLat), lng: Number(req.sceneLng) } : undefined);

  // Client's live GPS position (sent via POST /location/client-update → stored in fleetStore)
  const clientPos = req.clientId ? clientPositions[req.clientId] : undefined;
  const clientMarkers: ClientMarker[] = clientPos
    ? [{ id: req.clientId, lat: clientPos.lat, lng: clientPos.lng }]
    : [];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Request #{req.id}</h1>
          <p className="text-gray-500 text-sm">{formatDate(req.createdAt, 'PPpp')}</p>
        </div>
        <div className="flex gap-2 flex-wrap">
          {isPending && (
            <Button variant="primary" onClick={() => setShowAcceptModal(true)}>
              Accept & Dispatch
            </Button>
          )}
          {canCancel && (
            <Button variant="danger" onClick={() => setShowCancelModal(true)}>
              Cancel Request
            </Button>
          )}
          <Button variant="secondary" onClick={() => navigate('/requests')}>
            Back
          </Button>
        </div>
      </div>

      {/* Status banner */}
      <div className="bg-white rounded-lg shadow p-4 flex items-center gap-4 flex-wrap">
        <span className={`px-4 py-1.5 rounded-full text-sm font-semibold capitalize ${badgeClass}`}>
          {req.status?.replace(/_/g, ' ')}
        </span>
        <span className="text-gray-500 text-sm capitalize">
          {req.requestType?.replace(/_/g, ' ')}
          {req.emergencyType ? ` — ${req.emergencyType.replace(/_/g, ' ')}` : ''}
        </span>
        {(req.assignments ?? []).some((a: any) => a.isCrossTenant) && (
          <span className="px-3 py-1 rounded-full text-xs font-medium bg-purple-100 text-purple-800">
            Cross-tenant dispatch
          </span>
        )}
      </div>

      {/* Info Grid */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Request Information</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InfoRow label="Request Type" value={(req.requestType || 'N/A').replace(/_/g, ' ')} />
          <InfoRow label="Emergency Type" value={(req.emergencyType || 'General').replace(/_/g, ' ')} />
          <InfoRow label="Ambulances Needed" value={req.ambulancesNeeded || 1} />
          <InfoRow label="Client ID" value={`#${req.clientId}`} />
          <div className="sm:col-span-2">
            <InfoRow
              label="Scene Location"
              value={req.sceneAddress || (req.sceneLat ? `${Number(req.sceneLat).toFixed(5)}, ${Number(req.sceneLng).toFixed(5)}` : 'N/A')}
            />
          </div>
          {req.notes && (
            <div className="sm:col-span-2">
              <InfoRow label="Notes" value={req.notes} />
            </div>
          )}
        </div>
      </div>

      {/* UC-HA7: Patient medical data — admins/sysadmins only, for active requests.
          Loaded on demand; the server audit-logs every access. */}
      {['hospital_admin', 'hospital_sysadmin', 'super_admin'].includes(user?.role || '') && canCancel && (
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-gray-900">Patient Medical Data</h2>
            {!medical && (
              <Button variant="secondary" onClick={fetchMedical} disabled={medicalLoading}>
                {medicalLoading ? 'Loading…' : 'View Medical Data'}
              </Button>
            )}
          </div>
          {medical ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InfoRow label="Name" value={medical.fullName || 'N/A'} />
              <InfoRow label="Phone" value={medical.phone || 'N/A'} />
              <InfoRow label="Age" value={medical.age ?? 'N/A'} />
              <InfoRow label="Sex" value={medical.sex || 'N/A'} />
              <InfoRow label="Blood Group" value={medical.bloodGroup || 'Unknown'} />
              <InfoRow label="Allergies" value={medical.allergies || 'None recorded'} />
              <div className="sm:col-span-2">
                <InfoRow label="Chronic Conditions" value={medical.chronicConditions || 'None recorded'} />
              </div>
              <InfoRow label="Emergency Contact" value={medical.emergencyContactName || 'N/A'} />
              <InfoRow label="Emergency Phone" value={medical.emergencyContactPhone || 'N/A'} />
            </div>
          ) : (
            <p className="text-sm text-gray-500">Access is logged for compliance. Tap “View Medical Data” to reveal the patient's profile for this active request.</p>
          )}
        </div>
      )}

      {/* Live Trip Monitor (active trips) or static scene map */}
      {(mapRequests.length > 0 || liveAmbMarkers.length > 0) && (
        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-gray-900">
              {isActive ? 'Live Trip Monitor' : 'Scene Location'}
            </h2>
            {isActive && (
              <span className="flex items-center gap-1.5 text-xs text-green-600 font-medium">
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse inline-block" />
                Live tracking active
              </span>
            )}
          </div>
          <div className={`flex flex-col lg:flex-row gap-4 ${isActive && liveAmbMarkers.length > 0 ? 'lg:h-80' : 'lg:h-72'}`}>
            <div className="flex-1 h-72 lg:h-auto rounded-lg overflow-hidden">
              <MapComponent
                ambulances={liveAmbMarkers}
                requests={mapRequests}
                clients={clientMarkers}
                center={mapCenter ?? (req.sceneLat ? { lat: Number(req.sceneLat), lng: Number(req.sceneLng) } : { lat: 2.7747, lng: 32.2989 })}
                zoom={liveAmbMarkers.length > 0 ? 14 : 15}
              />
            </div>
            {/* Telemetry panel — only shown for active trips with live ambulances */}
            {isActive && liveAmbMarkers.length > 0 && (
              <div className="w-full lg:w-56 flex flex-col gap-2 overflow-y-auto max-h-60 lg:max-h-none">
                <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Ambulance Telemetry</p>
                {liveAmbMarkers.map((amb) => {
                  const asgn = (req.assignments ?? []).find((a: any) => a.ambulanceId === amb.id);
                  return (
                    <div key={amb.id} className="bg-gray-50 rounded-lg p-3 border border-gray-200">
                      <p className="text-sm font-semibold text-gray-900">{amb.plateNumber}</p>
                      {asgn?.roadDurationS != null && (
                        <p className="text-xs text-red-600 font-semibold mt-1">ETA: {formatDuration(asgn.roadDurationS)}</p>
                      )}
                      {asgn?.roadDistKm != null && (
                        <p className="text-xs text-gray-600">Distance: <span className="font-medium">{formatDistance(asgn.roadDistKm)}</span></p>
                      )}
                      {amb.speed != null && (
                        <p className="text-xs text-gray-600 mt-1">Speed: <span className="font-medium">{Math.round(amb.speed)} km/h</span></p>
                      )}
                      {amb.heading != null && (
                        <p className="text-xs text-gray-600">Heading: <span className="font-medium">{Math.round(amb.heading)}°</span></p>
                      )}
                      <p className="text-xs text-gray-500 mt-1">{num(amb.lat).toFixed(4)}, {num(amb.lng).toFixed(4)}</p>
                      <span className="inline-block mt-1.5 px-1.5 py-0.5 rounded text-xs bg-blue-100 text-blue-700 capitalize">
                        {amb.status.replace(/_/g, ' ')}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Timeline */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-base font-semibold text-gray-900 mb-4">Status Timeline</h2>
        <div className="space-y-3">
          <TimelineItem label="Request Created" time={req.createdAt} color="blue" />
          {assignment?.acceptedAt && <TimelineItem label="Request Accepted" time={assignment.acceptedAt} color="blue" />}
          {assignment?.enRouteAt && <TimelineItem label="Driver En Route" time={assignment.enRouteAt} color="blue" />}
          {assignment?.sceneArrivedAt && <TimelineItem label="Driver at Scene" time={assignment.sceneArrivedAt} color="blue" />}
          {assignment?.onBoardAt && <TimelineItem label="Patient On Board" time={assignment.onBoardAt} color="blue" />}
          {req.deliveryAt && <TimelineItem label="Trip Completed" time={req.deliveryAt} color="green" />}
          {(req.status === 'cancelled' || req.status === 'cancelled_admin') && (
            <TimelineItem label="Request Cancelled" time={req.updatedAt} color="red" />
          )}
        </div>
      </div>

      {/* Accept & Dispatch Modal */}
      <Modal isOpen={showAcceptModal} onClose={() => setShowAcceptModal(false)} title="Accept & Dispatch Request" size="sm">
        <form onSubmit={handleAccept} className="space-y-4">
          <p className="text-sm text-gray-600">
            Accepting will auto-dispatch to the nearest available driver. Optionally, manually assign a specific ambulance.
          </p>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Ambulance (optional — leave blank for auto-dispatch)
            </label>
            <select
              value={selectedAmbulanceId}
              onChange={e => setSelectedAmbulanceId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
            >
              <option value="">Auto-dispatch (nearest available)</option>
              {availableAmbulances.map((a: any) => (
                <option key={a.id} value={a.id}>
                  {a.plateNumber} — {a.driverName || 'Driver not assigned'} {a.model ? `(${a.model})` : ''}
                </option>
              ))}
            </select>
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setShowAcceptModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={acting}>Accept & Dispatch</Button>
          </div>
        </form>
      </Modal>

      {/* Cancel Modal */}
      <Modal isOpen={showCancelModal} onClose={() => setShowCancelModal(false)} title="Cancel Request" size="sm">
        <form onSubmit={handleCancel} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Reason (optional)</label>
            <textarea
              value={cancelReason}
              onChange={e => setCancelReason(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm"
              rows={3}
              placeholder="Enter reason for cancellation..."
            />
          </div>
          <div className="flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={() => setShowCancelModal(false)}>Back</Button>
            <Button type="submit" variant="danger" loading={acting}>Confirm Cancel</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

const InfoRow: React.FC<{ label: string; value: any }> = ({ label, value }) => (
  <div>
    <div className="text-xs font-medium text-gray-500 uppercase tracking-wide mb-0.5">{label}</div>
    <div className="text-sm font-medium text-gray-900 capitalize">{String(value ?? 'N/A')}</div>
  </div>
);

const TimelineItem: React.FC<{ label: string; time?: string; color: 'blue' | 'green' | 'red' }> = ({
  label, time, color,
}) => {
  const dot = color === 'green' ? 'bg-green-500' : color === 'red' ? 'bg-red-400' : 'bg-blue-500';
  return (
    <div className="flex items-start gap-3">
      <div className={`w-2.5 h-2.5 rounded-full mt-1.5 flex-shrink-0 ${dot}`} />
      <div>
        <div className="text-sm font-medium text-gray-900">{label}</div>
        {time && <div className="text-xs text-gray-500">{formatDate(time, 'PPpp')}</div>}
      </div>
    </div>
  );
};

export default RequestDetailPage;
