import React, {useEffect, useState, useCallback} from 'react';
import {useAuthStore} from '@/stores/authStore';
import {useFleetStore} from '@/stores/fleetStore';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import {showToast} from '@/components/ui/Toast';
import apiClient from '@/services/apiClient';
import {formatRelativeTime} from '@/utils/formatters';

interface CoordinationRequest {
  id: number;
  status: string;
  emergencyType?: string;
  ambulancesNeeded: number;
  slotsFilled: number;
  slotsRemaining: number;
  myPendingAssignments: number;
  sceneLat: number;
  sceneLng: number;
  sceneAddress?: string;
  clientName: string;
  clientPhone: string;
  createdAt: string;
}

const STATUS_BADGE: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  pending_no_units: 'bg-orange-100 text-orange-800',
  partially_accepted: 'bg-amber-100 text-amber-800',
};

const CoordinationPage: React.FC = () => {
  const {user} = useAuthStore();
  const {ambulances, fetchFleet} = useFleetStore();

  const [requests, setRequests] = useState<CoordinationRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const [forceDispatchModal, setForceDispatchModal] = useState<{open: boolean; requestId: number | null}>({open: false, requestId: null});
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState('');
  const [dispatchNotes, setDispatchNotes] = useState('');
  const [dispatching, setDispatching] = useState(false);

  // Available (not already en_route/busy) ambulances for force-dispatch
  const availableAmbs = ambulances.filter(a => a.status === 'available' && a.isActive);

  const fetchRequests = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    try {
      const res = await apiClient.get('/requests/coordination/pending');
      setRequests(res.data.data.requests || []);
    } catch {
      showToast('Failed to load coordination requests', 'error');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchRequests();
    fetchFleet();
    // Auto-refresh every 30 seconds
    const interval = setInterval(() => fetchRequests(true), 30000);
    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchRequests]);

  const openForceDispatch = (requestId: number) => {
    setForceDispatchModal({open: true, requestId});
    setSelectedAmbulanceId('');
    setDispatchNotes('');
  };

  const handleForceDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAmbulanceId || !forceDispatchModal.requestId) return;
    setDispatching(true);
    try {
      await apiClient.post(`/requests/${forceDispatchModal.requestId}/force-dispatch`, {
        ambulanceId: Number(selectedAmbulanceId),
        notes: dispatchNotes.trim() || undefined,
      });
      showToast('Ambulance dispatched successfully', 'success');
      setForceDispatchModal({open: false, requestId: null});
      fetchRequests(true);
    } catch (err: any) {
      showToast(err.message || 'Dispatch failed', 'error');
    } finally {
      setDispatching(false);
    }
  };

  const isSuperAdmin = user?.role === 'super_admin';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Dispatch Coordination</h1>
          <p className="mt-1 text-sm text-gray-500">
            Requests needing{isSuperAdmin ? ' ambulances across all tenants' : ' ambulances from your fleet'}.
            {' '}Auto-refreshes every 30s.
          </p>
        </div>
        <Button variant="outline" onClick={() => fetchRequests(true)} loading={refreshing}>
          Refresh
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-20">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-red-600" />
        </div>
      ) : requests.length === 0 ? (
        <div className="text-center py-20 text-gray-400">
          <svg className="mx-auto h-12 w-12 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
          </svg>
          <p className="text-lg font-medium">All requests are covered</p>
          <p className="text-sm mt-1">No pending coordination needed right now.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map(req => (
            <div
              key={req.id}
              className="bg-white rounded-lg border border-gray-200 shadow-sm p-5 flex flex-col sm:flex-row sm:items-center gap-4">
              {/* Left: request details */}
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-semibold text-gray-900">Request #{req.id}</span>
                  <span className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_BADGE[req.status] || 'bg-gray-100 text-gray-700'}`}>
                    {req.status.replace(/_/g, ' ')}
                  </span>
                  {req.emergencyType && (
                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700 capitalize">
                      {req.emergencyType}
                    </span>
                  )}
                </div>

                {/* Slot progress bar */}
                <div className="mt-2">
                  <div className="flex items-center justify-between text-xs text-gray-500 mb-1">
                    <span>Ambulance slots</span>
                    <span className="font-semibold text-gray-700">
                      {req.slotsFilled} / {req.ambulancesNeeded} filled — {req.slotsRemaining} still needed
                    </span>
                  </div>
                  <div className="w-full bg-gray-200 rounded-full h-2">
                    <div
                      className="bg-red-500 h-2 rounded-full transition-all"
                      style={{width: `${Math.min((req.slotsFilled / req.ambulancesNeeded) * 100, 100)}%`}}
                    />
                  </div>
                </div>

                <div className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                  <div className="text-gray-500">Client: <span className="text-gray-800 font-medium">{req.clientName}</span></div>
                  <div className="text-gray-500">Phone: <span className="text-gray-800">{req.clientPhone}</span></div>
                  <div className="text-gray-500">Created: <span className="text-gray-800">{formatRelativeTime(req.createdAt)}</span></div>
                  {req.myPendingAssignments > 0 && (
                    <div className="text-amber-600 font-medium">
                      {req.myPendingAssignments} pending from your fleet
                    </div>
                  )}
                </div>
              </div>

              {/* Right: action */}
              <div className="flex-shrink-0">
                <Button
                  size="sm"
                  onClick={() => openForceDispatch(req.id)}
                  disabled={availableAmbs.length === 0}>
                  Force Dispatch
                </Button>
                {availableAmbs.length === 0 && (
                  <p className="text-xs text-gray-400 mt-1 text-center">No available ambulances</p>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Force Dispatch Modal */}
      <Modal
        isOpen={forceDispatchModal.open}
        onClose={() => setForceDispatchModal({open: false, requestId: null})}
        title={`Force Dispatch — Request #${forceDispatchModal.requestId}`}>
        <form onSubmit={handleForceDispatch} className="space-y-4">
          <p className="text-sm text-gray-600">
            Manually assign one of your available ambulances to this request.
            The driver will receive an immediate push notification.
          </p>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Select Ambulance</label>
            <select
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              value={selectedAmbulanceId}
              onChange={e => setSelectedAmbulanceId(e.target.value)}
              required>
              <option value="">Choose an available ambulance...</option>
              {availableAmbs.map(a => (
                <option key={a.id} value={a.id}>
                  {a.plateNumber}{a.model ? ` — ${a.model}` : ''}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes (optional)</label>
            <textarea
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
              rows={2}
              placeholder="Reason for manual dispatch..."
              value={dispatchNotes}
              onChange={e => setDispatchNotes(e.target.value)}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setForceDispatchModal({open: false, requestId: null})}>
              Cancel
            </Button>
            <Button type="submit" loading={dispatching} disabled={!selectedAmbulanceId}>
              Dispatch Now
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default CoordinationPage;
