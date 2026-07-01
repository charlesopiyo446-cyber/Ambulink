import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import apiClient from '@/services/apiClient';
import { formatDate } from '@/utils/formatters';

const AmbulanceDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [ambulance, setAmbulance] = useState<any>(null);
  const [drivers, setDrivers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [editForm, setEditForm] = useState({ model: '', year: '', capacity: '', ambulance_type: 'BLS', fuel_level: '', insurance_expiry: '', maintenance_due_date: '' });
  const [selectedDriverId, setSelectedDriverId] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (id) { fetchAmbulance(); fetchDrivers(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fetchAmbulance = async () => {
    try {
      const response = await apiClient.get(`/ambulances/${id}`);
      const a = response.data.data;
      setAmbulance(a);
      setEditForm({
        model: a.model || '',
        year: a.year || '',
        capacity: a.capacity || '1',
        ambulance_type: a.ambulance_type || 'BLS',
        fuel_level: a.fuel_level !== null && a.fuel_level !== undefined ? String(a.fuel_level) : '',
        insurance_expiry: a.insurance_expiry ? a.insurance_expiry.split('T')[0] : '',
        maintenance_due_date: a.maintenance_due_date ? a.maintenance_due_date.split('T')[0] : '',
      });
    } catch {
      showToast('Failed to load ambulance', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchDrivers = async () => {
    try {
      const response = await apiClient.get('/users', { params: { role: 'driver' } });
      setDrivers(response.data.data.users || []);
    } catch { /* non-critical */ }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.patch(`/ambulances/${id}`, {
        model: editForm.model || undefined,
        year: editForm.year ? parseInt(editForm.year) : undefined,
        capacity: editForm.capacity ? parseInt(editForm.capacity) : undefined,
        ambulance_type: editForm.ambulance_type || undefined,
        fuel_level: editForm.fuel_level !== '' ? parseInt(editForm.fuel_level) : undefined,
        insurance_expiry: editForm.insurance_expiry || undefined,
        maintenance_due_date: editForm.maintenance_due_date || undefined,
      });
      showToast('Ambulance updated successfully', 'success');
      setShowEditModal(false);
      fetchAmbulance();
    } catch (err: any) {
      showToast(err.message || 'Failed to update ambulance', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleAssignDriver = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDriverId) return;
    setSaving(true);
    try {
      await apiClient.patch(`/ambulances/${id}/assign-driver`, { driverId: parseInt(selectedDriverId) });
      showToast('Driver assigned successfully', 'success');
      setShowAssignModal(false);
      fetchAmbulance();
    } catch (err: any) {
      showToast(err.message || 'Failed to assign driver', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSetMaintenance = async () => {
    try {
      await apiClient.patch(`/ambulances/${id}/status`, { status: 'maintenance' });
      showToast('Ambulance set to maintenance mode', 'warning');
      fetchAmbulance();
    } catch (err: any) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

  const handleSetAvailable = async () => {
    try {
      await apiClient.patch(`/ambulances/${id}/status`, { status: 'available' });
      showToast('Ambulance set to available', 'success');
      fetchAmbulance();
    } catch (err: any) {
      showToast(err.message || 'Failed to update status', 'error');
    }
  };

  if (loading) return <div className="text-center py-12">Loading...</div>;
  if (!ambulance) return <div className="text-center py-12">Ambulance not found</div>;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Ambulance {ambulance.plateNumber}</h1>
        <Button variant="secondary" onClick={() => navigate('/ambulances')}>Back</Button>
      </div>

      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Vehicle Information</h2>
        <div className="grid grid-cols-2 gap-4">
          <div><div className="text-sm text-gray-600">Plate Number</div><div className="font-medium">{ambulance.plateNumber}</div></div>
          <div><div className="text-sm text-gray-600">Type</div><div className="font-medium">{ambulance.ambulance_type || 'BLS'}</div></div>
          <div><div className="text-sm text-gray-600">Model</div><div className="font-medium">{ambulance.model || 'N/A'}</div></div>
          <div><div className="text-sm text-gray-600">Year</div><div className="font-medium">{ambulance.year || 'N/A'}</div></div>
          <div>
            <div className="text-sm text-gray-600">Status</div>
            <div className="font-medium capitalize">
              <span className={`px-3 py-1 rounded-full text-xs font-medium ${
                ambulance.status === 'available' ? 'bg-green-100 text-green-800' :
                ambulance.status === 'maintenance' ? 'bg-orange-100 text-orange-800' :
                ambulance.status === 'en_route' ? 'bg-blue-100 text-blue-800' :
                'bg-gray-100 text-gray-800'
              }`}>{ambulance.status}</span>
            </div>
          </div>
          <div><div className="text-sm text-gray-600">Capacity</div><div className="font-medium">{ambulance.capacity} patient(s)</div></div>
          <div>
            <div className="text-sm text-gray-600">Last Service</div>
            <div className="font-medium">{ambulance.lastServiceDate ? formatDate(ambulance.lastServiceDate, 'PP') : 'N/A'}</div>
          </div>
          {ambulance.driverName && (
            <div className="col-span-2">
              <div className="text-sm text-gray-600">Current Driver</div>
              <div className="font-medium">{ambulance.driverName}</div>
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3">
        <Button variant="primary" onClick={() => setShowEditModal(true)}>Edit Vehicle</Button>
        <Button variant="secondary" onClick={() => setShowAssignModal(true)}>Assign Driver</Button>
        {ambulance.status !== 'maintenance'
          ? <Button variant="warning" onClick={handleSetMaintenance}>Set Maintenance</Button>
          : <Button variant="success" onClick={handleSetAvailable}>Set Available</Button>
        }
      </div>

      {/* Fleet health info */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Fleet Health</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-sm text-gray-600">Ambulance Type</div>
            <div className="font-medium">{ambulance.ambulance_type || 'BLS'}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Fuel Level</div>
            <div className={`font-medium ${ambulance.fuel_level < 20 ? 'text-red-600' : ''}`}>
              {ambulance.fuel_level !== null && ambulance.fuel_level !== undefined ? `${ambulance.fuel_level}%` : 'Unknown'}
            </div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Insurance Expiry</div>
            <div className={`font-medium ${ambulance.insurance_expiry && new Date(ambulance.insurance_expiry) <= new Date(Date.now() + 30 * 86400000) ? 'text-red-600' : ''}`}>
              {ambulance.insurance_expiry ? new Date(ambulance.insurance_expiry).toLocaleDateString() : 'Not set'}
            </div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Maintenance Due</div>
            <div className={`font-medium ${ambulance.maintenance_due_date && new Date(ambulance.maintenance_due_date) <= new Date(Date.now() + 7 * 86400000) ? 'text-orange-600' : ''}`}>
              {ambulance.maintenance_due_date ? new Date(ambulance.maintenance_due_date).toLocaleDateString() : 'Not set'}
            </div>
          </div>
        </div>
      </div>

      {/* Edit Modal */}
      <Modal isOpen={showEditModal} onClose={() => setShowEditModal(false)} title="Edit Vehicle" size="lg">
        <form onSubmit={handleEdit} className="space-y-4">
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Model</label>
              <input value={editForm.model} onChange={e => setEditForm({ ...editForm, model: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="Toyota HiAce" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Ambulance Type</label>
              <select value={editForm.ambulance_type} onChange={e => setEditForm({ ...editForm, ambulance_type: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md">
                <option value="BLS">BLS — Basic Life Support</option>
                <option value="ALS">ALS — Advanced Life Support</option>
                <option value="Patient Transport">Patient Transport</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Year</label>
              <input type="number" value={editForm.year} onChange={e => setEditForm({ ...editForm, year: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md" min="1990" max="2100" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Capacity</label>
              <input type="number" value={editForm.capacity} onChange={e => setEditForm({ ...editForm, capacity: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md" min="1" max="10" />
            </div>
          </div>
          <div className="grid grid-cols-3 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Fuel Level (%)</label>
              <input type="number" value={editForm.fuel_level} onChange={e => setEditForm({ ...editForm, fuel_level: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md" min="0" max="100" placeholder="0–100" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Insurance Expiry</label>
              <input type="date" value={editForm.insurance_expiry} onChange={e => setEditForm({ ...editForm, insurance_expiry: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md" />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Maintenance Due</label>
              <input type="date" value={editForm.maintenance_due_date} onChange={e => setEditForm({ ...editForm, maintenance_due_date: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-md" />
            </div>
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowEditModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Assign Driver Modal */}
      <Modal isOpen={showAssignModal} onClose={() => setShowAssignModal(false)} title="Assign Driver" size="sm">
        <form onSubmit={handleAssignDriver} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Select Driver</label>
            <select
              required
              value={selectedDriverId}
              onChange={e => setSelectedDriverId(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
            >
              <option value="">-- Select a driver --</option>
              {drivers.map(d => (
                <option key={d.id} value={d.id}>{d.fullName} ({d.phone})</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowAssignModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Assign</Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

export default AmbulanceDetailPage;
