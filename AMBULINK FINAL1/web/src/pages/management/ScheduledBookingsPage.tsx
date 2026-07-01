import React, { useEffect, useState } from 'react';
import apiClient from '@/services/apiClient';
import { showToast } from '@/components/ui/Toast';
import { num, isValidCoord } from '@/utils/coords';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';
import { useAuthStore } from '@/stores/authStore';

interface Booking {
  id: number;
  clientId: number;
  status: string;
  sceneAddress?: string;
  sceneLat: number;
  sceneLng: number;
  destinationAddress?: string;
  pickupAt?: string;
  fareEstimateUgx?: number;
  notes?: string;
  createdAt: string;
  clientName?: string;
  assignedDriver?: string;
  assignedPlate?: string;
  paymentMethod?: string;
  paymentStatus?: string;
  paymentHoldId?: string;
  agreedAmountUgx?: number;
}

const STATUS_COLORS: Record<string, string> = {
  pending: 'bg-yellow-100 text-yellow-800',
  accepted: 'bg-blue-100 text-blue-800',
  in_progress: 'bg-indigo-100 text-indigo-800',
  completed: 'bg-green-100 text-green-800',
  cancelled: 'bg-red-100 text-red-800',
  rejected: 'bg-gray-100 text-gray-700',
};

const ScheduledBookingsPage: React.FC = () => {
  const { user } = useAuthStore();
  const canReleasePayment = ['hospital_admin', 'hospital_sysadmin'].includes(user?.role as string);
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState<'pending' | 'active' | 'history'>('pending');
  const [selected, setSelected] = useState<Booking | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [rejectReason, setRejectReason] = useState('');
  const [showRejectModal, setShowRejectModal] = useState(false);
  // Assign-ambulance flow (non-emergency: manual pick of a roadworthy unit, no nearest-search)
  const [assignFor, setAssignFor] = useState<Booking | null>(null);
  const [assignable, setAssignable] = useState<any[]>([]);
  const [assignDistanceKm, setAssignDistanceKm] = useState<number | null>(null);
  const [chosenAmb, setChosenAmb] = useState<number | null>(null);
  const [agreedAmount, setAgreedAmount] = useState('');
  const [assignLoading, setAssignLoading] = useState(false);

  const openAssign = async (booking: Booking) => {
    setAssignFor(booking); setChosenAmb(null); setAgreedAmount(''); setAssignable([]); setAssignDistanceKm(null);
    try {
      const res = await apiClient.get(`/requests/${booking.id}/assignable-ambulances`);
      setAssignable(res.data?.data?.ambulances || []);
      setAssignDistanceKm(res.data?.data?.distanceKm ?? null);
    } catch (e: any) {
      showToast(e.response?.data?.error?.message || 'Failed to load ambulances', 'error');
    }
  };

  const doAssign = async () => {
    if (!assignFor || !chosenAmb) return;
    setAssignLoading(true);
    try {
      await apiClient.post(`/requests/${assignFor.id}/assign-booking`, {
        ambulanceId: chosenAmb,
        agreedAmountUgx: agreedAmount.trim() ? Number(agreedAmount) : undefined,
      });
      showToast('Ambulance assigned to booking', 'success');
      setAssignFor(null);
      load();
    } catch (e: any) {
      showToast(e.response?.data?.error?.message || 'Failed to assign', 'error');
    } finally {
      setAssignLoading(false);
    }
  };

  const load = () => {
    setLoading(true);
    const statusMap: Record<string, string> = {
      pending: 'pending',
      active: 'accepted,in_progress,transporting',
      history: 'completed,cancelled,rejected',
    };
    apiClient.get('/requests', { params: { request_type: 'non_emergency', status: statusMap[activeTab], limit: 50 } })
      .then(res => setBookings(res.data.data?.requests || []))
      .catch(() => showToast('Failed to load bookings', 'error'))
      .finally(() => setLoading(false));
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [activeTab]);

  // A MoMo booking holds funds in escrow at booking; after the trip the admin/sysadmin
  // RELEASES (captures) them. Show the action only when funds are held and not yet
  // released/refunded.
  const needsRelease = (b: Booking) =>
    canReleasePayment && !!b.paymentHoldId &&
    b.paymentStatus !== 'released' && b.paymentStatus !== 'refunded';

  const releasePayment = async (b: Booking) => {
    setActionLoading(true);
    try {
      await apiClient.post('/payments/release', { holdId: b.paymentHoldId, requestId: b.id });
      showToast(`Payment released for booking #${b.id}`, 'success');
      load();
    } catch (e: any) {
      showToast(e.response?.data?.error?.message || e.message || 'Failed to release payment', 'error');
    } finally { setActionLoading(false); }
  };

  const handleReject = async () => {
    if (!selected) return;
    if (!rejectReason.trim()) {
      showToast('Rejection reason is required', 'error');
      return;
    }
    setActionLoading(true);
    try {
      await apiClient.patch(`/requests/${selected.id}/decline`, { reason: rejectReason });
      showToast('Booking rejected', 'success');
      setShowRejectModal(false);
      setSelected(null);
      setRejectReason('');
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || 'Failed to reject booking', 'error');
    } finally {
      setActionLoading(false);
    }
  };

  const tabs = ['pending', 'active', 'history'] as const;

  return (
    <div className="p-6 space-y-4">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Scheduled Bookings</h1>
        <p className="text-gray-500 text-sm mt-1">Review, approve, and assign drivers to pre-planned ambulance bookings</p>
      </div>

      {/* Tabs */}
      <div className="flex space-x-1 bg-gray-100 p-1 rounded-lg w-fit">
        {tabs.map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            className={`px-4 py-2 rounded-md text-sm font-medium transition capitalize ${
              activeTab === tab ? 'bg-white shadow text-gray-900' : 'text-gray-500 hover:text-gray-700'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-40 text-gray-500">Loading...</div>
        ) : bookings.length === 0 ? (
          <div className="flex items-center justify-center h-40 text-gray-400">
            No {activeTab} bookings found
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">ID</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Pickup</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Destination</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Scheduled</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Est. Cost</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {bookings.map(b => (
                <tr key={b.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-gray-500">#{b.id}</td>
                  <td className="px-4 py-3 max-w-[160px] truncate">{b.sceneAddress || (isValidCoord(b.sceneLat, b.sceneLng) ? `${num(b.sceneLat).toFixed(4)}, ${num(b.sceneLng).toFixed(4)}` : '—')}</td>
                  <td className="px-4 py-3 max-w-[160px] truncate">{b.destinationAddress || '—'}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{b.pickupAt ? new Date(b.pickupAt).toLocaleString() : 'ASAP'}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {b.fareEstimateUgx ? `UGX ${b.fareEstimateUgx.toLocaleString()}` : '—'}
                  </td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[b.status] || 'bg-gray-100 text-gray-700'}`}>
                      {b.status}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {b.status === 'pending' && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => openAssign(b)}
                          disabled={actionLoading}
                          className="px-2 py-1 bg-green-600 text-white rounded text-xs hover:bg-green-700 disabled:opacity-50"
                        >
                          Assign Ambulance
                        </button>
                        <button
                          onClick={() => { setSelected(b); setShowRejectModal(true); }}
                          className="px-2 py-1 bg-red-100 text-red-700 rounded text-xs hover:bg-red-200"
                        >
                          Reject
                        </button>
                      </div>
                    )}
                    {b.status !== 'pending' && (
                      needsRelease(b) ? (
                        <button
                          onClick={() => releasePayment(b)}
                          disabled={actionLoading}
                          className="px-2 py-1 bg-emerald-600 text-white rounded text-xs hover:bg-emerald-700 disabled:opacity-50"
                        >
                          💵 Release Payment{b.agreedAmountUgx ? ` · UGX ${Number(b.agreedAmountUgx).toLocaleString()}` : ''}
                        </button>
                      ) : b.paymentStatus === 'released' ? (
                        <span className="text-emerald-700 text-xs font-medium">Paid ✓</span>
                      ) : b.paymentStatus === 'refunded' ? (
                        <span className="text-amber-700 text-xs font-medium">Refunded</span>
                      ) : (
                        <span className="text-gray-400 text-xs">—</span>
                      )
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Reject Modal */}
      <Modal
        isOpen={showRejectModal}
        onClose={() => { setShowRejectModal(false); setRejectReason(''); }}
        title="Reject Booking Request"
      >
        <div className="space-y-4">
          <p className="text-sm text-gray-600">Please provide a mandatory rejection reason for Booking #{selected?.id}.</p>
          <textarea
            className="w-full border rounded-lg p-3 text-sm h-24 resize-none"
            placeholder="Reason for rejection..."
            value={rejectReason}
            onChange={e => setRejectReason(e.target.value)}
          />
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={() => { setShowRejectModal(false); setRejectReason(''); }}>
              Cancel
            </Button>
            <Button variant="danger" onClick={handleReject} loading={actionLoading} disabled={!rejectReason.trim()}>
              Reject Booking
            </Button>
          </div>
        </div>
      </Modal>

      {/* Assign Ambulance Modal — manual pick of a roadworthy unit (no nearest-search) */}
      <Modal isOpen={!!assignFor} onClose={() => setAssignFor(null)} title={`Assign Ambulance — Booking #${assignFor?.id}`}>
        <div className="space-y-3">
          <p className="text-xs text-gray-500">
            Roadworthy, free units in your fleet{assignDistanceKm != null ? ` · est. trip ${assignDistanceKm} km` : ''}. Prices are per-km (set by your tenant) × vehicle class.
          </p>
          {assignable.length === 0 ? (
            <p className="text-sm text-gray-500 py-4 text-center">No assignable ambulances (all in use, in maintenance, or flagged).</p>
          ) : (
            <div className="max-h-72 overflow-y-auto space-y-2">
              {assignable.map((a) => (
                <button key={a.id} onClick={() => setChosenAmb(a.id)}
                  className={`w-full text-left p-3 rounded-lg border ${chosenAmb === a.id ? 'border-green-500 bg-green-50' : 'border-gray-200 hover:border-gray-300'}`}>
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-sm text-gray-900">{a.plate_number}{a.model ? ` · ${a.model}` : ''}</span>
                    <span className="text-sm font-bold text-gray-800">
                      {a.quote?.free ? 'Free' : `${(a.quote?.fareUgx ?? 0).toLocaleString()} UGX`}
                    </span>
                  </div>
                  <div className="text-xs text-gray-500 mt-0.5">
                    {a.ambulance_type || 'Standard'}{a.quote && !a.quote.free ? ` · ${a.quote.perKm}/km × ${a.quote.classMultiplier}` : ''}
                    {a.driver_name ? ` · Driver: ${a.driver_name}` : ' · No driver deployed'}
                  </div>
                </button>
              ))}
            </div>
          )}
          <div>
            <label className="text-xs font-medium text-gray-600">Agreed amount (optional — bargained price, UGX)</label>
            <input type="number" value={agreedAmount} onChange={(e) => setAgreedAmount(e.target.value)} placeholder="Leave blank to use the quote / no charge"
              className="w-full border rounded-lg p-2 text-sm mt-1" />
          </div>
          <div className="flex gap-3 justify-end pt-1">
            <Button variant="secondary" onClick={() => setAssignFor(null)}>Cancel</Button>
            <Button variant="primary" onClick={doAssign} loading={assignLoading} disabled={!chosenAmb}>Assign</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default ScheduledBookingsPage;
