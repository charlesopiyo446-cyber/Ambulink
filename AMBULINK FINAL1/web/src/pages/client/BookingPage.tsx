/**
 * AMBULINK Client Booking Page (Web)
 * Allows authenticated clients to book a non-emergency ambulance.
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import apiClient from '@/services/apiClient';
import Button from '@/components/ui/Button';
import { showToast } from '@/components/ui/Toast';
import { useAuthStore } from '@/stores/authStore';
import { ROLES } from '@/utils/constants';
import { getPosition } from '@/utils/geo';

interface Tenant {
  id: number;
  name: string;
  district: string;
  type: string;
  isActive: boolean;
  serviceBillingPolicy?: 'free' | 'paid';
  service_billing_policy?: 'free' | 'paid';
}

const BookingPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const isDispatcher = user?.role === ROLES.DISPATCHER;

  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Form state
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [plateNumber, setPlateNumber] = useState('');
  const [destination, setDestination] = useState('');
  const [pickupTime, setPickupTime] = useState('');
  const [ambulancesNeeded, setAmbulancesNeeded] = useState(1);
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'momo'>('cash');
  const [agreedAmount, setAgreedAmount] = useState('');
  const [notes, setNotes] = useState('');
  // Dispatcher-only: on behalf of patient/caller
  const [onBehalfOfName, setOnBehalfOfName] = useState('');
  const [onBehalfOfPhone, setOnBehalfOfPhone] = useState('');

  // We use browser Geolocation API since this is a web client
  const [geoLoading, setGeoLoading] = useState(false);
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [geoError, setGeoError] = useState('');

  useEffect(() => {
    apiClient.get('/tenants').then(res => {
      const list: Tenant[] = res.data?.data?.tenants || [];
      setTenants(list.filter(t => t.isActive !== false));
    }).catch(() => {});
  }, []);

  const getLocation = () => {
    setGeoLoading(true);
    setGeoError('');
    getPosition().then(
      fix => { setCoords({ lat: fix.lat, lng: fix.lng }); setGeoLoading(false); },
      msg => { setGeoError(typeof msg === 'string' ? msg : 'Could not get location'); setGeoLoading(false); },
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    // Change Set C: location is OPTIONAL for non-emergency bookings — a destination
    // is enough for the crew to locate the patient.
    if (!selectedTenantId) {
      setError('Please select an ambulance service provider');
      return;
    }
    if (!destination.trim()) {
      setError('Please enter a destination address');
      return;
    }

    if (isDispatcher && !onBehalfOfName.trim()) {
      setError('Please enter the patient/caller name');
      return;
    }
    if (isDispatcher && !onBehalfOfPhone.trim()) {
      setError('Please enter the patient/caller phone number');
      return;
    }

    setLoading(true);
    try {
      const payload: any = {
        destination_address: destination,
        // Free providers bill nothing (Change Set B). Backend is authoritative; send 'none'.
        payment_method: isFreeTenant ? 'none' : paymentMethod,
        preferred_tenant_id: parseInt(selectedTenantId),
      };

      // Change Set C: include browser GPS only when captured (optional).
      if (coords) {
        payload.scene_lat = coords.lat;
        payload.scene_lng = coords.lng;
      }

      if (pickupTime) payload.pickup_at = pickupTime;
      if (plateNumber.trim()) payload.preferred_plate_number = plateNumber.trim().toUpperCase();
      if (!isFreeTenant && agreedAmount && !isNaN(Number(agreedAmount))) {
        payload.agreed_amount_ugx = parseFloat(agreedAmount);
      }
      if (notes.trim()) payload.notes = notes.trim();
      if (ambulancesNeeded > 1) payload.ambulances_needed = ambulancesNeeded;
      if (isDispatcher) {
        payload.on_behalf_of_name = onBehalfOfName.trim();
        payload.on_behalf_of_phone = onBehalfOfPhone.trim();
      }

      const res = await apiClient.post('/requests/non-emergency', payload);
      const requestId = res.data?.data?.requestId;

      showToast('Booking submitted successfully!', 'success');
      navigate(requestId ? `/track/${requestId}` : '/booking');
    } catch (err: any) {
      const msg =
        err.response?.data?.error?.message ||
        err.response?.data?.message ||
        err.message ||
        'Booking failed. Please try again.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const selectedTenant = tenants.find(t => t.id === parseInt(selectedTenantId));
  // Change Set B: a 'free' / government provider charges nothing — hide payment UI.
  const isFreeTenant = !!selectedTenant && (
    selectedTenant.serviceBillingPolicy === 'free' ||
    selectedTenant.service_billing_policy === 'free' ||
    selectedTenant.type === 'government'
  );

  return (
    <div className="max-w-2xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">
          {isDispatcher ? 'Book on Behalf of Patient' : 'Book Ambulance'}
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          {isDispatcher
            ? 'Place a non-emergency booking on behalf of a patient or caller'
            : 'Schedule a non-emergency ambulance transport'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white rounded-lg shadow p-6 space-y-5">
        {error && (
          <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded text-sm">
            {error}
          </div>
        )}

        {/* Dispatcher: on behalf of fields */}
        {isDispatcher && (
          <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 space-y-3">
            <p className="text-sm font-semibold text-blue-800">Patient / Caller Information</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Patient Name <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required={isDispatcher}
                  value={onBehalfOfName}
                  onChange={e => setOnBehalfOfName(e.target.value)}
                  placeholder="Full name of patient/caller"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">
                  Patient Phone <span className="text-red-500">*</span>
                </label>
                <input
                  type="tel"
                  required={isDispatcher}
                  value={onBehalfOfPhone}
                  onChange={e => setOnBehalfOfPhone(e.target.value)}
                  placeholder="+256..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-blue-500 focus:border-blue-500 sm:text-sm"
                />
              </div>
            </div>
          </div>
        )}

        {/* Location */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Your Current Location{' '}
            <span className="text-gray-400 font-normal">(Optional)</span>
          </label>
          {coords ? (
            <div className="flex items-center gap-3">
              <div className="flex-1 px-3 py-2 bg-green-50 border border-green-200 rounded-md text-sm text-green-700">
                Location captured: {coords.lat.toFixed(5)}, {coords.lng.toFixed(5)}
              </div>
              <button
                type="button"
                onClick={getLocation}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium"
              >
                Refresh
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <Button
                type="button"
                variant="secondary"
                onClick={getLocation}
                loading={geoLoading}
              >
                {geoLoading ? 'Getting Location...' : 'Get My Location'}
              </Button>
              {geoError && <p className="text-sm text-red-600">{geoError}</p>}
            </div>
          )}
        </div>

        {/* Service Provider */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Ambulance Service Provider <span className="text-red-500">*</span>
          </label>
          <select
            value={selectedTenantId}
            onChange={e => setSelectedTenantId(e.target.value)}
            required
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
          >
            <option value="">— Select provider —</option>
            {tenants.map(t => (
              <option key={t.id} value={t.id}>
                {t.name} — {t.district} (ID: {t.id})
              </option>
            ))}
          </select>
          {selectedTenant && (
            <p className="text-xs text-gray-500 mt-1">
              Type: {selectedTenant.type} &nbsp;|&nbsp; District: {selectedTenant.district}
            </p>
          )}
        </div>

        {/* Ambulances Needed */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Number of Ambulances Needed
          </label>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setAmbulancesNeeded(n => Math.max(1, n - 1))}
              className="w-8 h-8 rounded-full border border-gray-300 flex items-center justify-center text-lg font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              disabled={ambulancesNeeded <= 1}
            >
              −
            </button>
            <span className="text-lg font-semibold text-gray-900 w-6 text-center">{ambulancesNeeded}</span>
            <button
              type="button"
              onClick={() => setAmbulancesNeeded(n => Math.min(3, n + 1))}
              className="w-8 h-8 rounded-full border border-gray-300 flex items-center justify-center text-lg font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
              disabled={ambulancesNeeded >= 3}
            >
              +
            </button>
            <span className="text-xs text-gray-500">Max 3 for non-emergency bookings</span>
          </div>
        </div>

        {/* Preferred Plate Number */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Preferred Ambulance Plate Number{' '}
            <span className="text-gray-400 font-normal">(Optional)</span>
          </label>
          <input
            type="text"
            value={plateNumber}
            onChange={e => setPlateNumber(e.target.value)}
            placeholder="e.g. UAZ 123A"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm uppercase"
          />
        </div>

        {/* Destination */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Destination Address <span className="text-red-500">*</span>
          </label>
          <input
            type="text"
            required
            value={destination}
            onChange={e => setDestination(e.target.value)}
            placeholder="e.g. Gulu Regional Hospital, Plot 14 Acholi Road"
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
          />
        </div>

        {/* Pickup Time */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Agreed Pickup Time{' '}
            <span className="text-gray-400 font-normal">(Optional — leave blank for ASAP)</span>
          </label>
          <input
            type="datetime-local"
            value={pickupTime}
            onChange={e => setPickupTime(e.target.value)}
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
          />
        </div>

        {/* Payment — only when the selected provider charges (Change Set B). */}
        {isFreeTenant ? (
          <div className="bg-green-50 border border-green-200 rounded-md px-4 py-3">
            <p className="text-sm font-semibold text-green-800">Free service</p>
            <p className="text-xs text-green-700 mt-0.5">
              {selectedTenant?.name} provides this ambulance service at no charge. No payment required.
            </p>
          </div>
        ) : (
          <>
            {/* Payment Method */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-2">
                Payment Method <span className="text-red-500">*</span>
              </label>
              <div className="flex gap-3">
                {(['cash', 'momo'] as const).map(m => (
                  <label
                    key={m}
                    className={`flex items-center gap-2 px-4 py-2 border rounded-md cursor-pointer text-sm font-medium ${
                      paymentMethod === m
                        ? 'border-red-500 bg-red-50 text-red-700'
                        : 'border-gray-300 text-gray-700 hover:border-gray-400'
                    }`}
                  >
                    <input
                      type="radio"
                      name="paymentMethod"
                      value={m}
                      checked={paymentMethod === m}
                      onChange={() => setPaymentMethod(m)}
                      className="sr-only"
                    />
                    {m === 'cash' ? 'Cash' : 'Mobile Money (MTN MoMo)'}
                  </label>
                ))}
              </div>
            </div>

            {/* Agreed Amount */}
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Agreed Amount (UGX){' '}
                <span className="text-gray-400 font-normal">(Optional)</span>
              </label>
              <input
                type="number"
                min="0"
                value={agreedAmount}
                onChange={e => setAgreedAmount(e.target.value)}
                placeholder="e.g. 75000"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
              />
              {agreedAmount && !isNaN(Number(agreedAmount)) && Number(agreedAmount) > 0 && (
                <p className="text-xs text-green-600 mt-1">
                  Agreed: UGX {Number(agreedAmount).toLocaleString()}
                </p>
              )}
            </div>
          </>
        )}

        {/* Notes */}
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">
            Special Instructions{' '}
            <span className="text-gray-400 font-normal">(Optional)</span>
          </label>
          <textarea
            value={notes}
            onChange={e => setNotes(e.target.value)}
            rows={3}
            placeholder="e.g. patient is on a stretcher, needs oxygen..."
            className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm resize-none"
          />
        </div>

        <div className="flex justify-between items-center pt-2">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="text-sm text-gray-500 hover:text-gray-700"
          >
            Cancel
          </button>
          <Button
            type="submit"
            variant="primary"
            size="lg"
            loading={loading}
          >
            Confirm & Book
          </Button>
        </div>
      </form>
    </div>
  );
};

export default BookingPage;
