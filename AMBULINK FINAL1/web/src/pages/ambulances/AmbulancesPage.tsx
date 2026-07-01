import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFleetStore } from '@/stores/fleetStore';
import { useAuthStore } from '@/stores/authStore';
import DataTable from '@/components/data/DataTable';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import apiClient from '@/services/apiClient';

const emptyForm = { plateNumber: '', ambulanceType: 'BLS', model: '', year: '', capacity: '1', tenantId: '' };

const AmbulancesPage: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuthStore();
  const { ambulances, loading, fetchFleet, addAmbulance } = useFleetStore();
  const [showModal, setShowModal] = useState(false);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);
  const [tenants, setTenants] = useState<any[]>([]);

  const isSuperAdmin = user?.role === 'super_admin';

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchFleet(); }, []);

  useEffect(() => {
    if (isSuperAdmin) {
      apiClient.get('/tenants').then(res => {
        setTenants((res.data.data.tenants || []).filter((t: any) => t.isActive));
      }).catch(() => {});
    }
  }, [isSuperAdmin]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSuperAdmin && !form.tenantId) {
      showToast('Please select a tenant', 'error');
      return;
    }
    setSaving(true);
    try {
      await addAmbulance({
        plateNumber: form.plateNumber,
        ambulance_type: form.ambulanceType,
        model: form.model || undefined,
        year: form.year ? parseInt(form.year) : undefined,
        capacity: parseInt(form.capacity) || 1,
        tenantId: form.tenantId ? parseInt(form.tenantId) : undefined,
      } as any);
      showToast('Ambulance added successfully', 'success');
      setShowModal(false);
      setForm({ ...emptyForm });
    } catch (err: any) {
      showToast(err.message || 'Failed to add ambulance', 'error');
    } finally {
      setSaving(false);
    }
  };

  const getStatusColor = (status: string) => ({
    available:    'bg-green-100 text-green-800',
    en_route:     'bg-blue-100 text-blue-800',
    transporting: 'bg-purple-100 text-purple-800',
    maintenance:  'bg-orange-100 text-orange-800',
    offline:      'bg-gray-100 text-gray-800',
  }[status] || 'bg-gray-100 text-gray-800');

  const columns = [
    { key: 'plateNumber', label: 'Plate Number' },
    { key: 'ambulance_type', label: 'Type', render: (v: string) => v || 'BLS' },
    { key: 'model', label: 'Model', render: (v: string) => v || '—' },
    {
      key: 'status',
      label: 'Status',
      render: (v: string) => (
        <span className={`capitalize px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(v)}`}>{v?.replace(/_/g, ' ')}</span>
      ),
    },
    {
      key: 'fuel_level',
      label: 'Fuel',
      render: (v: number) => v !== null && v !== undefined
        ? <span className={v < 20 ? 'text-red-600 font-semibold' : ''}>{v}%</span>
        : '—',
    },
    { key: 'currentDriverId', label: 'Driver', render: (v: number) => v ? `Driver #${v}` : 'Unassigned' },
    {
      key: 'actions',
      label: '',
      render: (_: any, row: any) => (
        <Button size="sm" variant="secondary" onClick={() => navigate(`/ambulances/${row.id}`)}>View</Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Ambulances</h1>
          <p className="text-gray-600">Manage your fleet</p>
        </div>
        <Button variant="primary" onClick={() => { setForm({ ...emptyForm }); setShowModal(true); }}>
          Add Ambulance
        </Button>
      </div>

      <DataTable columns={columns} data={ambulances} loading={loading} />

      <Modal isOpen={showModal} onClose={() => setShowModal(false)} title="Add New Ambulance" size="md">
        <form onSubmit={handleAdd} className="space-y-4">
          {isSuperAdmin && (
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">
                Tenant <span className="text-red-500">*</span>
              </label>
              <select
                required
                value={form.tenantId}
                onChange={e => setForm({ ...form, tenantId: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md">
                <option value="">— Select a tenant —</option>
                {tenants.map(t => (
                  <option key={t.id} value={t.id}>{t.name} — {t.district}</option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Plate Number <span className="text-red-500">*</span></label>
            <input
              required
              value={form.plateNumber}
              onChange={e => setForm({ ...form, plateNumber: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
              placeholder="UAX 123B"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Ambulance Type <span className="text-red-500">*</span></label>
            <select
              value={form.ambulanceType}
              onChange={e => setForm({ ...form, ambulanceType: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
            >
              <option value="BLS">BLS — Basic Life Support</option>
              <option value="ALS">ALS — Advanced Life Support</option>
              <option value="Patient Transport">Patient Transport</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Model</label>
            <input
              value={form.model}
              onChange={e => setForm({ ...form, model: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
              placeholder="Toyota HiAce"
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Year</label>
              <input
                type="number"
                value={form.year}
                onChange={e => setForm({ ...form, year: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md"
                placeholder="2022" min="1990" max="2100"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Capacity (patients)</label>
              <input
                type="number"
                value={form.capacity}
                onChange={e => setForm({ ...form, capacity: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md"
                min="1" max="10"
              />
            </div>
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Add Ambulance</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default AmbulancesPage;
