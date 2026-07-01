import React, { useEffect, useState } from 'react';
import DataTable from '@/components/data/DataTable';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import apiClient from '@/services/apiClient';

const emptyForm = {
  name: '', type: 'hospital' as 'hospital' | 'independent' | 'government',
  district: '', region: '', contactPhone: '', contactEmail: '', dpoEmail: '',
  coverageRadiusKm: '',
  baseFare: '', perKm: '', waitingChargePerMin: '',
};

const TenantManagementPage: React.FC = () => {
  const [tenants,      setTenants]      = useState<any[]>([]);
  const [loading,      setLoading]      = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [editTenant,   setEditTenant]   = useState<any>(null);
  const [form,         setForm]         = useState({ ...emptyForm });
  const [saving,       setSaving]       = useState(false);

  useEffect(() => { fetchTenants(); }, []);

  const fetchTenants = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/tenants');
      setTenants(res.data.data.tenants || []);
    } catch {
      showToast('Failed to load tenants', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Backend expects snake_case; rate_card must be a JSON string (validator uses isJSON())
  const buildPayload = () => ({
    name:                form.name,
    type:                form.type,
    district:            form.district,
    region:              form.region,
    contact_phone:       form.contactPhone,
    contact_email:       form.contactEmail || undefined,
    dpo_email:           form.dpoEmail     || undefined,
    coverage_radius_km:  form.coverageRadiusKm ? parseFloat(form.coverageRadiusKm) : undefined,
    rate_card: (form.baseFare || form.perKm || form.waitingChargePerMin)
      ? JSON.stringify({
          base_fare:              parseFloat(form.baseFare)             || 0,
          per_km:                 parseFloat(form.perKm)                || 0,
          waiting_charge_per_min: parseFloat(form.waitingChargePerMin)  || 0,
        })
      : undefined,
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/tenants', buildPayload());
      showToast('Tenant created successfully', 'success');
      setShowAddModal(false);
      setForm({ ...emptyForm });
      fetchTenants();
    } catch (err: any) {
      showToast(err.message || 'Failed to create tenant', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTenant) return;
    setSaving(true);
    try {
      await apiClient.patch(`/tenants/${editTenant.id}`, buildPayload());
      showToast('Tenant updated successfully', 'success');
      setEditTenant(null);
      fetchTenants();
    } catch (err: any) {
      showToast(err.message || 'Failed to update tenant', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDeactivate = async (tenant: any) => {
    try {
      await apiClient.delete(`/tenants/${tenant.id}`);
      showToast(`${tenant.name} deactivated`, 'success');
      fetchTenants();
    } catch (err: any) {
      showToast(err.message || 'Failed to deactivate tenant', 'error');
    }
  };

  const openEdit = (tenant: any) => {
    let rc: any = {};
    try { rc = typeof tenant.rateCard === 'string' ? JSON.parse(tenant.rateCard) : (tenant.rateCard || {}); } catch { rc = {}; }
    setEditTenant(tenant);
    setForm({
      name:                tenant.name         || '',
      type:                tenant.type         || 'hospital',
      district:            tenant.district     || '',
      region:              tenant.region       || '',
      contactPhone:        tenant.contactPhone || '',
      contactEmail:        tenant.contactEmail || '',
      dpoEmail:            tenant.dpoEmail     || '',
      coverageRadiusKm:    tenant.coverageRadiusKm?.toString() || '',
      baseFare:            (rc.base_fare              ?? rc.baseFare           ?? '')?.toString(),
      perKm:               (rc.per_km                 ?? rc.perKm              ?? '')?.toString(),
      waitingChargePerMin: (rc.waiting_charge_per_min ?? rc.waitingChargePerMin ?? '')?.toString(),
    });
  };

  const columns = [
    { key: 'id', label: 'ID' },
    { key: 'name', label: 'Name' },
    { key: 'type', label: 'Type', render: (v: string) => v.charAt(0).toUpperCase() + v.slice(1) },
    { key: 'district', label: 'District' },
    { key: 'contactPhone', label: 'Phone' },
    {
      key: 'isActive',
      label: 'Status',
      render: (v: boolean) => (
        <span className={`px-3 py-1 rounded-full text-xs font-medium ${v ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
          {v ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (_: any, row: any) => (
        <div className="flex space-x-2">
          <Button size="sm" variant="secondary" onClick={() => openEdit(row)}>Edit</Button>
          <Button size="sm" variant="danger" onClick={() => handleDeactivate(row)}>Deactivate</Button>
        </div>
      ),
    },
  ];

  const TenantForm = ({ onSubmit, submitLabel }: { onSubmit: (e: React.FormEvent) => void; submitLabel: string }) => (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Organization Name</label>
          <input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="Gulu Regional Hospital" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Type</label>
          <select value={form.type} onChange={e => setForm({ ...form, type: e.target.value as any })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md">
            <option value="hospital">Hospital</option>
            <option value="independent">Independent</option>
            <option value="government">Government</option>
          </select>
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">District</label>
          <input required value={form.district} onChange={e => setForm({ ...form, district: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="Gulu" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Region</label>
          <input required value={form.region} onChange={e => setForm({ ...form, region: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="Northern Uganda" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Contact Phone</label>
          <input required type="tel" value={form.contactPhone} onChange={e => setForm({ ...form, contactPhone: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="+256771234567" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Contact Email</label>
          <input type="email" value={form.contactEmail} onChange={e => setForm({ ...form, contactEmail: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="admin@hospital.ug" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">DPO Email</label>
          <input type="email" value={form.dpoEmail} onChange={e => setForm({ ...form, dpoEmail: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="dpo@hospital.ug" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1">Coverage Radius (km)</label>
          <input type="number" value={form.coverageRadiusKm} onChange={e => setForm({ ...form, coverageRadiusKm: e.target.value })}
            className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="50" />
        </div>
      </div>

      <div className="border-t pt-4">
        <p className="text-sm font-semibold text-gray-700 mb-3">Rate Card (UGX)</p>
        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Base Fare</label>
            <input type="number" value={form.baseFare} onChange={e => setForm({ ...form, baseFare: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="50000" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Per Km</label>
            <input type="number" value={form.perKm} onChange={e => setForm({ ...form, perKm: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="2000" />
          </div>
          <div>
            <label className="block text-xs font-medium text-gray-600 mb-1">Waiting / Min</label>
            <input type="number" value={form.waitingChargePerMin} onChange={e => setForm({ ...form, waitingChargePerMin: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="500" />
          </div>
        </div>
      </div>

      <div className="flex justify-end space-x-3 pt-2">
        <Button type="button" variant="secondary" onClick={() => { setShowAddModal(false); setEditTenant(null); }}>Cancel</Button>
        <Button type="submit" variant="primary" loading={saving}>{submitLabel}</Button>
      </div>
    </form>
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Tenant Management</h1>
        <Button variant="primary" onClick={() => { setForm({ ...emptyForm }); setShowAddModal(true); }}>
          + Add Tenant
        </Button>
      </div>

      <DataTable columns={columns} data={tenants} loading={loading} />

      <Modal isOpen={showAddModal} onClose={() => setShowAddModal(false)} title="Add New Tenant" size="lg">
        <TenantForm onSubmit={handleCreate} submitLabel="Create Tenant" />
      </Modal>

      <Modal isOpen={!!editTenant} onClose={() => setEditTenant(null)} title={`Edit — ${editTenant?.name}`} size="lg">
        <TenantForm onSubmit={handleEdit} submitLabel="Save Changes" />
      </Modal>

    </div>
  );
};

export default TenantManagementPage;
