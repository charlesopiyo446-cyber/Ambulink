/**
 * Client & Dispatcher "My Requests / My Submissions" page.
 * Lists all past and active requests with tracking links.
 * Provides Emergency SOS for clients and dispatchers (dispatcher adds on_behalf_of fields).
 */

import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import { formatDate } from '@/utils/formatters';
import { showToast } from '@/components/ui/Toast';
import { useAuthStore } from '@/stores/authStore';
import { ROLES } from '@/utils/constants';
import { getPosition } from '@/utils/geo';
import MapComponent from '@/components/data/MapComponent';

// Fallback map centre when we have no fix yet (Gulu region). The client can tap the
// map to drop their location pin from here.
const DEFAULT_CENTER = { lat: 2.7747, lng: 32.2989 };

const EMERGENCY_TYPES = [
  { key: 'general',  label: 'General',  emoji: '🚨' },
  { key: 'accident', label: 'Accident', emoji: '🚗' },
  { key: 'cardiac',  label: 'Cardiac',  emoji: '❤️' },
  { key: 'obstetric',label: 'Obstetric',emoji: '🤱' },
  { key: 'trauma',   label: 'Trauma',   emoji: '🩹' },
  { key: 'other',    label: 'Other',    emoji: '⚕️' },
];

const SOSModal: React.FC<{ onClose: () => void; isDispatcher?: boolean }> = ({ onClose, isDispatcher }) => {
  const navigate = useNavigate();
  const [emergencyType, setEmergencyType] = useState('general');
  const [ambulancesNeeded, setAmbulancesNeeded] = useState(1);
  const [geoLoading, setGeoLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number; accuracy: number } | null>(null);
  const [geoError, setGeoError] = useState('');
  // Dispatcher-only
  const [onBehalfOfName, setOnBehalfOfName] = useState('');
  const [onBehalfOfPhone, setOnBehalfOfPhone] = useState('');

  const acquireLocation = useCallback(() => {
    setGeoLoading(true);
    setGeoError('');
    getPosition().then(
      fix => { setCoords({ lat: fix.lat, lng: fix.lng, accuracy: fix.accuracy }); setGeoLoading(false); },
      msg => { setGeoError(typeof msg === 'string' ? msg : 'Could not get location'); setGeoLoading(false); },
    );
  }, []);

  useEffect(() => { acquireLocation(); }, [acquireLocation]);

  const handleSOS = async () => {
    if (!coords) { showToast('Location unavailable', 'error'); return; }
    if (isDispatcher && !onBehalfOfName.trim()) { showToast('Please enter the caller\'s name', 'error'); return; }
    if (isDispatcher && !onBehalfOfPhone.trim()) { showToast('Please enter the caller\'s phone', 'error'); return; }
    setSubmitting(true);
    try {
      const payload: any = {
        scene_lat: coords.lat,
        scene_lng: coords.lng,
        // Report the real fix accuracy (was hardcoded 50). The backend accepts a coarse
        // scene fix for emergencies, so a desktop Wi-Fi/IP location still dispatches —
        // it just records the true uncertainty instead of pretending it's 50 m.
        scene_accuracy_m: Math.round(coords.accuracy || 50),
        emergency_type: emergencyType,
        ambulances_needed: ambulancesNeeded,
      };
      if (isDispatcher) {
        payload.on_behalf_of_name = onBehalfOfName.trim();
        payload.on_behalf_of_phone = onBehalfOfPhone.trim();
      }
      const res = await apiClient.post('/requests/emergency', payload);
      const reqId = res.data?.data?.requestId;
      showToast('Emergency request sent!', 'success');
      onClose();
      if (reqId) navigate(`/track/${reqId}`);
    } catch (err: any) {
      showToast(err.response?.data?.message || 'Failed to submit SOS', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 flex items-end sm:items-center justify-center z-50 p-4">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl w-full max-w-md">
        <div className="p-5 border-b border-gray-100">
          <h2 className="text-xl font-bold text-red-600">
            🚨 {isDispatcher ? 'Emergency Request for Caller' : 'Emergency SOS'}
          </h2>
          <p className={`text-sm mt-0.5 ${!geoLoading && !coords && geoError ? 'text-red-600' : 'text-gray-500'}`}>
            {geoLoading
              ? 'Acquiring location...'
              : coords
              ? `Location set (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)}) — tap the map to adjust`
              : `${geoError || 'Could not detect your location.'} Tap the map below to set it manually.`}
          </p>
          {!geoLoading && (
            <button type="button" onClick={acquireLocation}
              className="mt-1 text-sm font-medium text-red-600 underline hover:text-red-700">
              {coords ? 'Re-detect my location' : 'Retry auto-location'}
            </button>
          )}
        </div>
        <div className="p-5 space-y-4">
          {/* Location map — always available so the request can be fired even when the
              browser blocks/loses geolocation (insecure context, denied permission, or a
              desktop with no GPS). Auto-detected position pre-pins; tapping re-pins. */}
          <div className="rounded-xl overflow-hidden border border-gray-200 h-44">
            <MapComponent
              clients={coords ? [{ id: 0, lat: coords.lat, lng: coords.lng }] : []}
              center={coords ?? DEFAULT_CENTER}
              zoom={coords ? 15 : 12}
              onMapClick={(lat, lng) => { setCoords({ lat, lng, accuracy: 50 }); setGeoError(''); }}
            />
          </div>

          {/* Dispatcher: caller info */}
          {isDispatcher && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 space-y-2">
              <p className="text-xs font-semibold text-blue-800 uppercase tracking-wide">Caller Information</p>
              <input
                type="text"
                value={onBehalfOfName}
                onChange={e => setOnBehalfOfName(e.target.value)}
                placeholder="Caller's full name *"
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
              />
              <input
                type="tel"
                value={onBehalfOfPhone}
                onChange={e => setOnBehalfOfPhone(e.target.value)}
                placeholder="Caller's phone number *"
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-blue-500 focus:border-blue-500"
              />
            </div>
          )}

          <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">Emergency Type</p>
            <div className="grid grid-cols-3 gap-2">
              {EMERGENCY_TYPES.map(t => (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setEmergencyType(t.key)}
                  className={`flex flex-col items-center gap-1 py-3 rounded-xl border-2 text-sm font-medium transition-colors ${
                    emergencyType === t.key
                      ? 'border-red-500 bg-red-50 text-red-700'
                      : 'border-gray-200 text-gray-700 hover:border-gray-300'
                  }`}
                >
                  <span className="text-xl">{t.emoji}</span>
                  <span>{t.label}</span>
                </button>
              ))}
            </div>
          </div>
          <div>
            <p className="text-sm font-semibold text-gray-700 mb-2">Ambulances Needed</p>
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => setAmbulancesNeeded(n => Math.max(1, n - 1))}
                className="w-9 h-9 rounded-full border border-gray-300 text-lg font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                disabled={ambulancesNeeded <= 1}>−</button>
              <span className="text-xl font-bold text-gray-900 w-6 text-center">{ambulancesNeeded}</span>
              <button type="button" onClick={() => setAmbulancesNeeded(n => Math.min(10, n + 1))}
                className="w-9 h-9 rounded-full border border-gray-300 text-lg font-bold text-gray-700 hover:bg-gray-50 disabled:opacity-40"
                disabled={ambulancesNeeded >= 10}>+</button>
              <span className="text-xs text-gray-400">Max 10</span>
            </div>
          </div>
        </div>
        <div className="p-5 border-t border-gray-100 flex gap-3">
          <button type="button" onClick={onClose}
            className="flex-1 py-3 border border-gray-300 rounded-xl text-sm font-medium text-gray-700 hover:bg-gray-50">
            Cancel
          </button>
          <button
            type="button"
            onClick={handleSOS}
            disabled={!coords || submitting}
            className="flex-1 py-3 bg-red-600 text-white rounded-xl text-sm font-bold hover:bg-red-700 disabled:opacity-50"
          >
            {submitting ? 'Sending...' : 'Get Ambulance'}
          </button>
        </div>
      </div>
    </div>
  );
};

const STATUS_BADGE: Record<string, string> = {
  pending:            'bg-yellow-100 text-yellow-800',
  in_progress:        'bg-blue-100 text-blue-800',
  partially_accepted: 'bg-blue-100 text-blue-800',
  transporting:       'bg-indigo-100 text-indigo-800',
  completed:          'bg-green-100 text-green-800',
  cancelled:          'bg-red-100 text-red-800',
  cancelled_admin:    'bg-red-100 text-red-800',
  failed:             'bg-gray-100 text-gray-800',
};

const ACTIVE_STATUSES = new Set(['pending', 'partially_accepted', 'in_progress', 'transporting']);

interface Request {
  id: number;
  requestType: string;
  emergencyType?: string;
  status: string;
  createdAt: string;
  ambulancesNeeded: number;
  sceneLat?: number;
  sceneLng?: number;
  hasFeedback?: boolean;
}

const StarRow: React.FC<{ label: string; value: number; onChange: (v: number) => void }> = ({ label, value, onChange }) => (
  <div className="flex items-center justify-between py-1.5">
    <span className="text-sm text-gray-700">{label}</span>
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map(s => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(s)}
          className={`text-lg leading-none ${s <= value ? 'text-yellow-400' : 'text-gray-300'}`}
        >
          ★
        </button>
      ))}
    </div>
  </div>
);

const FeedbackModal: React.FC<{
  requestId: number;
  onClose: () => void;
  onSubmitted: (reqId: number) => void;
}> = ({ requestId, onClose, onSubmitted }) => {
  const [rating, setRating] = useState(0);
  const [responseTimeRating, setResponseTimeRating] = useState(0);
  const [driverConductRating, setDriverConductRating] = useState(0);
  const [vehicleConditionRating, setVehicleConditionRating] = useState(0);
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (rating === 0) return;
    setSubmitting(true);
    try {
      await apiClient.post(`/requests/${requestId}/feedback`, {
        rating,
        comment: comment.trim() || undefined,
        response_time_rating: responseTimeRating || undefined,
        driver_conduct_rating: driverConductRating || undefined,
        vehicle_condition_rating: vehicleConditionRating || undefined,
      });
      showToast('Feedback submitted. Thank you!', 'success');
      onSubmitted(requestId);
      onClose();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || 'Failed to submit feedback', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl w-full max-w-md">
        <div className="p-5 border-b border-gray-100">
          <h2 className="text-lg font-semibold text-gray-900">Rate Your Experience</h2>
          <p className="text-sm text-gray-500 mt-0.5">Trip #{requestId}</p>
        </div>
        <form onSubmit={handleSubmit} className="p-5 space-y-3">
          <StarRow label="Overall Rating *" value={rating} onChange={setRating} />
          <StarRow label="Response Time" value={responseTimeRating} onChange={setResponseTimeRating} />
          <StarRow label="Driver Conduct" value={driverConductRating} onChange={setDriverConductRating} />
          <StarRow label="Vehicle Condition" value={vehicleConditionRating} onChange={setVehicleConditionRating} />
          <div>
            <textarea
              value={comment}
              onChange={e => setComment(e.target.value)}
              placeholder="Additional comments (optional)"
              rows={3}
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm resize-none mt-1"
            />
          </div>
          <div className="flex justify-end gap-3 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:text-gray-800">
              Skip
            </button>
            <button
              type="submit"
              disabled={rating === 0 || submitting}
              className="px-4 py-2 bg-yellow-500 text-white rounded-lg text-sm font-medium hover:bg-yellow-600 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Feedback'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

const MyRequestsPage: React.FC = () => {
  const { user } = useAuthStore();
  const isDispatcher = user?.role === ROLES.DISPATCHER;
  const [requests, setRequests] = useState<Request[]>([]);
  const [loading, setLoading] = useState(true);
  const [feedbackRequestId, setFeedbackRequestId] = useState<number | null>(null);
  const [ratedIds, setRatedIds] = useState<Set<number>>(new Set());
  const [showSOS, setShowSOS] = useState(false);

  useEffect(() => {
    apiClient.get('/requests')
      .then(res => setRequests(res.data?.data?.requests ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const handleFeedbackSubmitted = (reqId: number) => {
    setRatedIds(prev => new Set(prev).add(reqId));
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-48">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600" />
      </div>
    );
  }

  return (
    <div className="max-w-2xl mx-auto space-y-4">
      {showSOS && <SOSModal onClose={() => setShowSOS(false)} isDispatcher={isDispatcher} />}
      {feedbackRequestId && (
        <FeedbackModal
          requestId={feedbackRequestId}
          onClose={() => setFeedbackRequestId(null)}
          onSubmitted={handleFeedbackSubmitted}
        />
      )}

      {/* Emergency SOS Banner */}
      <div className="bg-red-600 rounded-xl p-4 flex items-center justify-between shadow-sm">
        <div>
          <p className="text-white font-bold text-base">
            {isDispatcher ? 'Caller needs emergency ambulance?' : 'Emergency? Need an ambulance now?'}
          </p>
          <p className="text-red-100 text-xs mt-0.5">
            {isDispatcher ? 'Place emergency request on behalf of caller' : 'Uses your browser location — works instantly'}
          </p>
        </div>
        <button
          onClick={() => setShowSOS(true)}
          className="px-5 py-2.5 bg-white text-red-600 font-bold rounded-lg text-sm shadow hover:bg-red-50 flex-shrink-0"
        >
          🚑 Get Ambulance
        </button>
      </div>

      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            {isDispatcher ? 'My Submissions' : 'My Requests'}
          </h1>
          <p className="text-sm text-gray-500">
            {isDispatcher ? 'Requests you submitted on behalf of patients' : 'Your ambulance request history'}
          </p>
        </div>
        <Link
          to="/booking"
          className="px-4 py-2 bg-red-600 text-white rounded-lg text-sm font-medium hover:bg-red-700"
        >
          + {isDispatcher ? 'New Booking' : 'New Booking'}
        </Link>
      </div>

      {requests.length === 0 && (
        <div className="text-center py-12 text-gray-400">
          <p className="text-lg">No requests yet</p>
          <Link to="/booking" className="text-red-600 text-sm mt-2 inline-block hover:underline">
            {isDispatcher ? 'Book for a patient' : 'Book an ambulance'}
          </Link>
        </div>
      )}

      <div className="space-y-3">
        {requests.map((req) => {
          const isActive = ACTIVE_STATUSES.has(req.status);
          const isCompleted = req.status === 'completed';
          const hasRated = ratedIds.has(req.id) || req.hasFeedback;
          return (
            <div key={req.id} className="bg-white rounded-lg shadow p-4">
              <div className="flex items-start justify-between">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="font-semibold text-gray-900">Request #{req.id}</span>
                    <span className={`px-2 py-0.5 rounded-full text-xs font-medium capitalize ${STATUS_BADGE[req.status] ?? 'bg-gray-100 text-gray-700'}`}>
                      {req.status.replace(/_/g, ' ')}
                    </span>
                    {req.requestType === 'emergency' && (
                      <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-red-100 text-red-700">
                        🚨 Emergency
                      </span>
                    )}
                  </div>
                  {req.emergencyType && (
                    <p className="text-sm text-gray-500 capitalize mt-0.5">{req.emergencyType.replace(/_/g, ' ')}</p>
                  )}
                  <p className="text-xs text-gray-400 mt-1">{formatDate(req.createdAt, 'PPpp')}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  {isActive && (
                    <Link
                      to={`/track/${req.id}`}
                      className="px-3 py-1 bg-blue-600 text-white rounded text-xs font-medium hover:bg-blue-700"
                    >
                      Track Live
                    </Link>
                  )}
                  {!isActive && (
                    <Link
                      to={`/track/${req.id}`}
                      className="px-3 py-1 bg-gray-100 text-gray-700 rounded text-xs font-medium hover:bg-gray-200"
                    >
                      View Details
                    </Link>
                  )}
                  {isCompleted && !hasRated && (
                    <button
                      onClick={() => setFeedbackRequestId(req.id)}
                      className="px-3 py-1 bg-yellow-400 text-white rounded text-xs font-medium hover:bg-yellow-500"
                    >
                      ⭐ Rate
                    </button>
                  )}
                  {isCompleted && hasRated && (
                    <span className="px-2 py-0.5 rounded text-xs text-yellow-600 bg-yellow-50">
                      ★ Rated
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

export default MyRequestsPage;
