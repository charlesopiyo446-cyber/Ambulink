import React, { useEffect, useState } from 'react';
import apiClient from '@/services/apiClient';
import { showToast } from '@/components/ui/Toast';

interface AmbulanceAlert {
  id: number;
  plateNumber: string;
  status: string;
  fuelLevel?: number;
  maintenanceDueDate?: string;
  insuranceExpiry?: string;
}

interface FleetHealth {
  lowFuel: AmbulanceAlert[];
  maintenanceDue: AmbulanceAlert[];
  insuranceExpiring: AmbulanceAlert[];
  offline: AmbulanceAlert[];
  summary: {
    lowFuelCount: number;
    maintenanceDueCount: number;
    insuranceExpiringCount: number;
    offlineCount: number;
  };
}

const badge = (label: string, color: string) => (
  <span className={`inline-block px-2 py-0.5 rounded text-xs font-semibold ${color}`}>{label}</span>
);

const AmbulanceRow: React.FC<{ a: AmbulanceAlert; detail?: string }> = ({ a, detail }) => (
  <tr className="hover:bg-gray-50">
    <td className="px-4 py-2 font-mono text-sm">{a.plateNumber}</td>
    <td className="px-4 py-2 capitalize text-sm">{a.status.replace('_', ' ')}</td>
    <td className="px-4 py-2 text-sm text-gray-600">{detail}</td>
  </tr>
);

const SummaryCard: React.FC<{ label: string; count: number; color: string; icon: string }> = ({ label, count, color, icon }) => (
  <div className={`rounded-lg p-5 ${color} flex items-center space-x-4`}>
    <span className="text-4xl">{icon}</span>
    <div>
      <div className="text-3xl font-bold">{count}</div>
      <div className="text-sm opacity-80">{label}</div>
    </div>
  </div>
);

const FleetHealthPage: React.FC = () => {
  const [health, setHealth] = useState<FleetHealth | null>(null);
  const [loading, setLoading] = useState(true);

  const load = () => {
    setLoading(true);
    apiClient.get('/ambulances/fleet-health')
      .then(res => setHealth(res.data.data))
      .catch(() => showToast('Failed to load fleet health data', 'error'))
      .finally(() => setLoading(false));
  };

  useEffect(() => { load(); }, []);

  if (loading) {
    return <div className="flex items-center justify-center h-64 text-gray-500">Loading fleet health...</div>;
  }

  if (!health) return null;

  const { summary } = health;
  const totalAlerts = summary.lowFuelCount + summary.maintenanceDueCount + summary.insuranceExpiringCount;

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Fleet Health Dashboard</h1>
          <p className="text-gray-500 text-sm mt-1">
            {totalAlerts === 0
              ? 'All ambulances are in good health.'
              : `${totalAlerts} alert${totalAlerts > 1 ? 's' : ''} require attention.`}
          </p>
        </div>
        <button
          onClick={load}
          className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition"
        >
          Refresh
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <SummaryCard label="Low Fuel (<20%)" count={summary.lowFuelCount} color="bg-orange-50 text-orange-800" icon="⛽" />
        <SummaryCard label="Maintenance Due" count={summary.maintenanceDueCount} color="bg-yellow-50 text-yellow-800" icon="🔧" />
        <SummaryCard label="Insurance Expiring" count={summary.insuranceExpiringCount} color="bg-red-50 text-red-800" icon="📄" />
        <SummaryCard label="Offline" count={summary.offlineCount} color="bg-gray-100 text-gray-700" icon="📴" />
      </div>

      {/* Low Fuel */}
      {health.lowFuel.length > 0 && (
        <div className="bg-white rounded-lg border border-orange-200 shadow-sm">
          <div className="px-4 py-3 border-b border-orange-100 flex items-center space-x-2">
            <span className="text-xl">⛽</span>
            <h2 className="font-semibold text-orange-800">Low Fuel Ambulances</h2>
            {badge(`${health.lowFuel.length}`, 'bg-orange-100 text-orange-800')}
          </div>
          <table className="w-full text-sm">
            <thead className="bg-orange-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Plate</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Fuel Level</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {health.lowFuel.map(a => (
                <AmbulanceRow key={a.id} a={a} detail={`${a.fuelLevel}%`} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Maintenance Due */}
      {health.maintenanceDue.length > 0 && (
        <div className="bg-white rounded-lg border border-yellow-200 shadow-sm">
          <div className="px-4 py-3 border-b border-yellow-100 flex items-center space-x-2">
            <span className="text-xl">🔧</span>
            <h2 className="font-semibold text-yellow-800">Maintenance Due Soon (within 7 days)</h2>
            {badge(`${health.maintenanceDue.length}`, 'bg-yellow-100 text-yellow-800')}
          </div>
          <table className="w-full text-sm">
            <thead className="bg-yellow-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Plate</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Due Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {health.maintenanceDue.map(a => (
                <AmbulanceRow key={a.id} a={a} detail={a.maintenanceDueDate ? new Date(a.maintenanceDueDate).toLocaleDateString() : '—'} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Insurance Expiring */}
      {health.insuranceExpiring.length > 0 && (
        <div className="bg-white rounded-lg border border-red-200 shadow-sm">
          <div className="px-4 py-3 border-b border-red-100 flex items-center space-x-2">
            <span className="text-xl">📄</span>
            <h2 className="font-semibold text-red-800">Insurance Expiring Soon (within 30 days)</h2>
            {badge(`${health.insuranceExpiring.length}`, 'bg-red-100 text-red-800')}
          </div>
          <table className="w-full text-sm">
            <thead className="bg-red-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Plate</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Expiry Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {health.insuranceExpiring.map(a => (
                <AmbulanceRow key={a.id} a={a} detail={a.insuranceExpiry ? new Date(a.insuranceExpiry).toLocaleDateString() : '—'} />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Offline */}
      {health.offline.length > 0 && (
        <div className="bg-white rounded-lg border border-gray-200 shadow-sm">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center space-x-2">
            <span className="text-xl">📴</span>
            <h2 className="font-semibold text-gray-700">Offline Ambulances</h2>
            {badge(`${health.offline.length}`, 'bg-gray-100 text-gray-700')}
          </div>
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Plate</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500 uppercase">Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {health.offline.map(a => (
                <AmbulanceRow key={a.id} a={a} detail="Not deployed" />
              ))}
            </tbody>
          </table>
        </div>
      )}

      {totalAlerts === 0 && health.offline.length === 0 && (
        <div className="bg-green-50 border border-green-200 rounded-lg p-8 text-center">
          <div className="text-5xl mb-3">✅</div>
          <div className="text-green-800 font-semibold text-lg">All systems healthy</div>
          <div className="text-green-600 text-sm mt-1">No fleet health alerts at this time.</div>
        </div>
      )}
    </div>
  );
};

export default FleetHealthPage;
