import React, { useEffect, useState } from 'react';
import Button from '@/components/ui/Button';
import { showToast } from '@/components/ui/Toast';
import apiClient from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

const emptyRateCard = { baseFare: 0, perKm: 0, waitingChargePerMin: 0 };

const SettingsPage: React.FC = () => {
  const { user } = useAuthStore();
  const isSuperAdmin = user?.role === 'super_admin';

  const [tenants, setTenants] = useState<any[]>([]);
  const [selectedTenantId, setSelectedTenantId] = useState<string>(user?.tenantId?.toString() || '');
  const [rateCard, setRateCard] = useState({ ...emptyRateCard });
  const [loading, setLoading] = useState(false);
  const [fetchingCard, setFetchingCard] = useState(false);

  useEffect(() => {
    if (isSuperAdmin) {
      apiClient.get('/tenants').then(res => {
        const list: any[] = res.data.data.tenants || [];
        setTenants(list.filter(t => t.isActive));
      }).catch(() => {});
    }
  }, [isSuperAdmin]);

  useEffect(() => {
    if (selectedTenantId) {
      loadRateCard(selectedTenantId);
    } else {
      setRateCard({ ...emptyRateCard });
    }
  }, [selectedTenantId]);

  const loadRateCard = async (tenantId: string) => {
    setFetchingCard(true);
    try {
      const res = await apiClient.get(`/tenants/${tenantId}`);
      const tenant = res.data.data.tenant;
      let rc: any = {};
      try {
        rc = typeof tenant.rateCard === 'string' ? JSON.parse(tenant.rateCard) : (tenant.rateCard || {});
      } catch { rc = {}; }
      setRateCard({
        baseFare:            parseFloat(rc.base_fare              ?? rc.baseFare           ?? 0) || 0,
        perKm:               parseFloat(rc.per_km                 ?? rc.perKm              ?? 0) || 0,
        waitingChargePerMin: parseFloat(rc.waiting_charge_per_min ?? rc.waitingChargePerMin ?? 0) || 0,
      });
    } catch {
      showToast('Failed to load tenant rate card', 'error');
    } finally {
      setFetchingCard(false);
    }
  };

  const handleSave = async () => {
    if (!selectedTenantId) {
      showToast('Select a tenant first', 'error');
      return;
    }
    setLoading(true);
    try {
      await apiClient.patch(`/tenants/${selectedTenantId}`, {
        rate_card: JSON.stringify({
          base_fare:              rateCard.baseFare,
          per_km:                 rateCard.perKm,
          waiting_charge_per_min: rateCard.waitingChargePerMin,
        }),
      });
      showToast('Rate card saved successfully', 'success');
    } catch (error: any) {
      showToast(error.message || 'Failed to save settings', 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Settings</h1>

      {isSuperAdmin && (
        <div className="bg-white rounded-lg shadow p-6">
          <label className="block text-sm font-medium text-gray-700 mb-2">Select Tenant to Configure</label>
          <select
            value={selectedTenantId}
            onChange={e => setSelectedTenantId(e.target.value)}
            className="w-full max-w-sm px-3 py-2 border border-gray-300 rounded-md">
            <option value="">— Choose a tenant —</option>
            {tenants.map(t => (
              <option key={t.id} value={t.id}>{t.name} — {t.district}</option>
            ))}
          </select>
        </div>
      )}

      {selectedTenantId ? (
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Rate Card Configuration (UGX)</h2>
          {fetchingCard ? (
            <p className="text-sm text-gray-500">Loading…</p>
          ) : (
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Base Fare</label>
                <input type="number" value={rateCard.baseFare}
                  onChange={e => setRateCard({ ...rateCard, baseFare: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Per Kilometer</label>
                <input type="number" value={rateCard.perKm}
                  onChange={e => setRateCard({ ...rateCard, perKm: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md" />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-2">Waiting Charge / Minute</label>
                <input type="number" value={rateCard.waitingChargePerMin}
                  onChange={e => setRateCard({ ...rateCard, waitingChargePerMin: parseFloat(e.target.value) || 0 })}
                  className="w-full px-3 py-2 border border-gray-300 rounded-md" />
              </div>
              <div className="mt-6">
                <Button variant="primary" onClick={handleSave} loading={loading}>Save Settings</Button>
              </div>
            </div>
          )}
        </div>
      ) : !isSuperAdmin ? (
        <div className="bg-white rounded-lg shadow p-6">
          <p className="text-sm text-gray-500">No tenant assigned to your account. Contact a super admin.</p>
        </div>
      ) : null}
    </div>
  );
};

export default SettingsPage;
