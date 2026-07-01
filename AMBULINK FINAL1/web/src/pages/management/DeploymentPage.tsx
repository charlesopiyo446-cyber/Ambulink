import React, {useEffect, useState} from 'react';
import {useDeploymentStore, Deployment} from '@/stores/deploymentStore';
import {useFleetStore} from '@/stores/fleetStore';
import {useAuthStore} from '@/stores/authStore';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import {showToast} from '@/components/ui/Toast';
import apiClient from '@/services/apiClient';
import {formatRelativeTime} from '@/utils/formatters';

const SOURCE_LABEL: Record<string, string> = {
  self: 'Self',
  fleet_manager: 'Fleet Manager',
  admin: 'Admin',
};

const DeploymentPage: React.FC = () => {
  const {user} = useAuthStore();
  const {deployments, loading, actionLoading, error, fetchDeployments, deployDriver, undeployDriver, clearError} =
    useDeploymentStore();
  const {drivers, fetchDrivers} = useFleetStore();

  const [showDeployModal, setShowDeployModal] = useState(false);
  const [form, setForm] = useState({driverId: '', ambulanceId: '', notes: ''});
  const [undeployingId, setUndeployingId] = useState<number | null>(null);

  // Available ambulances (offline) for deployment
  const [availableAmbs, setAvailableAmbs] = useState<any[]>([]);

  // UC-FM10: deployment history (past deployment records)
  const [history, setHistory] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);
  const loadHistory = async () => {
    try {
      const res = await apiClient.get('/deployment/history', { params: { limit: 50 } });
      setHistory(res.data?.data?.deployments ?? res.data?.data ?? []);
    } catch { /* ignore */ }
  };

  useEffect(() => {
    fetchDeployments();
    fetchDrivers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (showDeployModal) {
      fetchOfflineAmbulances();
    }
  }, [showDeployModal]);

  const fetchOfflineAmbulances = async () => {
    try {
      const res = await apiClient.get('/ambulances', {params: {status: 'offline'}});
      setAvailableAmbs(res.data.data.ambulances || []);
    } catch {
      setAvailableAmbs([]);
    }
  };

  // Drivers not currently deployed
  const undeployedDriverIds = new Set(deployments.map((d) => d.driverId));
  const availableDrivers = drivers.filter(
    (d) => d.role === 'driver' && d.isActive !== false && !undeployedDriverIds.has(d.id),
  );

  const handleDeploy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.driverId || !form.ambulanceId) {
      showToast('Select both a driver and an ambulance', 'error');
      return;
    }
    try {
      await deployDriver({
        driverId: Number(form.driverId),
        ambulanceId: Number(form.ambulanceId),
        notes: form.notes.trim() || undefined,
      });
      showToast('Driver deployed successfully', 'success');
      setShowDeployModal(false);
      setForm({driverId: '', ambulanceId: '', notes: ''});
    } catch (err: any) {
      showToast(err.message || 'Deployment failed', 'error');
    }
  };

  const handleUndeploy = async (deployment: Deployment) => {
    if (!window.confirm(`End deployment for ${deployment.driverName} (${deployment.plateNumber})?`)) return;
    setUndeployingId(deployment.id);
    try {
      await undeployDriver(deployment.id);
      showToast('Driver undeployed', 'success');
    } catch (err: any) {
      showToast(err.message || 'Undeploy failed', 'error');
    } finally {
      setUndeployingId(null);
    }
  };

  const isSuperAdmin = user?.role === 'super_admin';

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Deployments</h1>
          <p className="mt-1 text-sm text-gray-500">
            Active driver–ambulance deployments. Each deployed device sends GPS every 5 minutes.
          </p>
        </div>
        {(user?.role === 'fleet_manager' || user?.role === 'hospital_admin' || user?.role === 'hospital_sysadmin' || isSuperAdmin) && (
          <Button onClick={() => setShowDeployModal(true)}>
            + Deploy Driver
          </Button>
        )}
      </div>

      {error && (
        <div className="rounded-md bg-red-50 p-4 text-sm text-red-700 flex justify-between items-center">
          <span>{error}</span>
          <button onClick={clearError} className="ml-4 text-red-500 hover:text-red-700 font-medium">Dismiss</button>
        </div>
      )}

      {/* Stats row */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard label="Active Deployments" value={deployments.length} color="green" />
        <StatCard
          label="Self-Deployed"
          value={deployments.filter((d) => d.deploymentSource === 'self').length}
          color="blue"
        />
        <StatCard
          label="Manager-Deployed"
          value={deployments.filter((d) => d.deploymentSource !== 'self').length}
          color="orange"
        />
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-16">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-600" />
        </div>
      ) : deployments.length === 0 ? (
        <div className="text-center py-16 text-gray-400">
          <svg className="mx-auto h-12 w-12 mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5}
              d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7" />
          </svg>
          <p className="text-lg font-medium">No active deployments</p>
          <p className="text-sm mt-1">Drivers will appear here once deployed.</p>
        </div>
      ) : (
        <div className="bg-white shadow-sm rounded-lg overflow-hidden border border-gray-200">
          <table className="min-w-full divide-y divide-gray-200">
            <thead className="bg-gray-50">
              <tr>
                {['Driver', 'Ambulance', 'Deployed', 'Last GPS', 'Source', 'Actions'].map((h) => (
                  <th key={h} className="px-6 py-3 text-left text-xs font-semibold text-gray-500 uppercase tracking-wider">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="bg-white divide-y divide-gray-100">
              {deployments.map((dep) => (
                <tr key={dep.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-medium text-gray-900">{dep.driverName}</div>
                    <div className="text-sm text-gray-500">{dep.driverPhone}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-medium text-gray-900">{dep.plateNumber}</div>
                    {dep.model && <div className="text-sm text-gray-500">{dep.model}</div>}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-600">
                    {formatRelativeTime(dep.deployedAt)}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm">
                    {dep.lastGpsAt ? (
                      <span className="text-green-600">{formatRelativeTime(dep.lastGpsAt)}</span>
                    ) : (
                      <span className="text-gray-400">No ping yet</span>
                    )}
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${
                      dep.deploymentSource === 'self'
                        ? 'bg-blue-100 text-blue-800'
                        : 'bg-orange-100 text-orange-800'
                    }`}>
                      {SOURCE_LABEL[dep.deploymentSource] || dep.deploymentSource}
                    </span>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <Button
                      variant="danger"
                      size="sm"
                      loading={undeployingId === dep.id}
                      onClick={() => handleUndeploy(dep)}>
                      Undeploy
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* UC-FM10: Deployment History */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-gray-900">Deployment History</h2>
          <Button
            variant="secondary"
            onClick={() => { const next = !showHistory; setShowHistory(next); if (next && history.length === 0) loadHistory(); }}
          >
            {showHistory ? 'Hide' : 'Show History'}
          </Button>
        </div>
        {showHistory && (
          history.length === 0 ? (
            <p className="text-sm text-gray-500 mt-4">No past deployment records.</p>
          ) : (
            <div className="overflow-x-auto mt-4">
              <table className="min-w-full divide-y divide-gray-200">
                <thead>
                  <tr className="text-left text-xs font-medium text-gray-500 uppercase">
                    <th className="px-3 py-2">Driver</th>
                    <th className="px-3 py-2">Ambulance</th>
                    <th className="px-3 py-2">Source</th>
                    <th className="px-3 py-2">Deployed</th>
                    <th className="px-3 py-2">Ended</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 text-sm">
                  {history.map((h: any) => (
                    <tr key={h.id}>
                      <td className="px-3 py-2">{h.driverName ?? h.driver_name ?? `#${h.driverId ?? h.driver_id}`}</td>
                      <td className="px-3 py-2">{h.plateNumber ?? h.plate_number ?? '—'}</td>
                      <td className="px-3 py-2">{SOURCE_LABEL[h.deploymentSource ?? h.deployment_source] ?? (h.deploymentSource ?? h.deployment_source ?? '—')}</td>
                      <td className="px-3 py-2">{h.deployedAt ?? h.deployed_at ? formatRelativeTime(h.deployedAt ?? h.deployed_at) : '—'}</td>
                      <td className="px-3 py-2">{(h.undeployedAt ?? h.undeployed_at) ? formatRelativeTime(h.undeployedAt ?? h.undeployed_at) : 'Active'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        )}
      </div>

      {/* Deploy Modal */}
      <Modal isOpen={showDeployModal} onClose={() => setShowDeployModal(false)} title="Deploy Driver to Ambulance">
        <form onSubmit={handleDeploy} className="space-y-4">
          <p className="text-sm text-gray-500">
            The driver will receive a push notification and their device will begin sending GPS every 5 minutes.
          </p>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Driver</label>
            <select
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              value={form.driverId}
              onChange={(e) => setForm((f) => ({...f, driverId: e.target.value}))}
              required>
              <option value="">Select a driver...</option>
              {availableDrivers.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.fullName} — {d.phone}
                </option>
              ))}
            </select>
            {availableDrivers.length === 0 && (
              <p className="text-xs text-amber-600 mt-1">All drivers are currently deployed.</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Ambulance</label>
            <select
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500"
              value={form.ambulanceId}
              onChange={(e) => setForm((f) => ({...f, ambulanceId: e.target.value}))}
              required>
              <option value="">Select an ambulance...</option>
              {availableAmbs.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.plateNumber}{a.model ? ` — ${a.model}` : ''}
                </option>
              ))}
            </select>
            {availableAmbs.length === 0 && (
              <p className="text-xs text-amber-600 mt-1">No offline ambulances available.</p>
            )}
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Notes (optional)</label>
            <textarea
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-red-500 resize-none"
              rows={3}
              placeholder="Shift notes, equipment, special instructions..."
              value={form.notes}
              onChange={(e) => setForm((f) => ({...f, notes: e.target.value}))}
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <Button type="button" variant="outline" onClick={() => setShowDeployModal(false)}>
              Cancel
            </Button>
            <Button type="submit" loading={actionLoading}>
              Deploy Driver
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
};

const StatCard: React.FC<{label: string; value: number; color: 'green' | 'blue' | 'orange'}> = ({
  label,
  value,
  color,
}) => {
  const colors = {
    green: 'bg-green-50 text-green-700 border-green-200',
    blue: 'bg-blue-50 text-blue-700 border-blue-200',
    orange: 'bg-orange-50 text-orange-700 border-orange-200',
  };
  return (
    <div className={`rounded-lg border p-4 ${colors[color]}`}>
      <p className="text-sm font-medium opacity-75">{label}</p>
      <p className="text-3xl font-bold mt-1">{value}</p>
    </div>
  );
};

export default DeploymentPage;
