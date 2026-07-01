import React, { useEffect, useState } from 'react';
import apiClient from '@/services/apiClient';
import { showToast } from '@/components/ui/Toast';
import Modal from '@/components/ui/Modal';
import Button from '@/components/ui/Button';

interface Incident {
  id: number;
  driverName: string;
  ambulancePlate: string;
  incidentType: string;
  severity?: string;
  requestId?: number;
  description: string;
  latitude?: number;
  longitude?: number;
  incidentTime: string;
  resolutionStatus: string;
  resolutionNotes?: string;
  resolvedAt?: string;
}

const TYPE_LABELS: Record<string, string> = {
  accident:         '💥 Accident',
  breakdown:        '🔧 Breakdown',
  medical:          '🏥 Medical Emergency',
  road_hazard:      '🚧 Road Hazard',
  patient_behavior: '👤 Patient Behavior',
  other:            '⚠️ Other',
};

const SEVERITY_COLORS: Record<string, string> = {
  low:      'bg-green-100 text-green-800',
  medium:   'bg-yellow-100 text-yellow-800',
  high:     'bg-red-100 text-red-800',
  critical: 'bg-red-200 text-red-900 font-bold',
};

const STATUS_COLORS: Record<string, string> = {
  reported: 'bg-red-100 text-red-800',
  under_review: 'bg-yellow-100 text-yellow-800',
  resolved: 'bg-green-100 text-green-800',
  closed: 'bg-gray-100 text-gray-700',
};

const IncidentReportsPage: React.FC = () => {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<Incident | null>(null);
  const [statusForm, setStatusForm] = useState({ resolution_status: '', resolution_notes: '' });
  const [saving, setSaving] = useState(false);
  const [filterStatus, setFilterStatus] = useState('');
  const [filterType, setFilterType] = useState('');

  // The /incidents API returns snake_case columns (driver_name, incident_type,
  // resolution_status, …) but this component renders camelCase fields. Map them
  // here so the table + status modal show real values instead of blanks.
  const normalize = (r: any): Incident => ({
    id: r.id,
    driverName: r.driver_name ?? r.driverName,
    ambulancePlate: r.ambulance_plate ?? r.ambulancePlate,
    incidentType: r.incident_type ?? r.incidentType,
    severity: r.severity,
    requestId: r.request_id ?? r.requestId,
    description: r.description,
    latitude: r.latitude,
    longitude: r.longitude,
    incidentTime: r.incident_time ?? r.incidentTime,
    resolutionStatus: r.resolution_status ?? r.resolutionStatus,
    resolutionNotes: r.resolution_notes ?? r.resolutionNotes,
    resolvedAt: r.resolved_at ?? r.resolvedAt,
  });

  const load = () => {
    setLoading(true);
    const params: Record<string, any> = { limit: 50 };
    if (filterStatus) params.status = filterStatus;
    if (filterType) params.incident_type = filterType;

    apiClient.get('/incidents', { params })
      .then(res => {
        setIncidents((res.data.data?.incidents || []).map(normalize));
        setTotal(res.data.data?.total || 0);
      })
      .catch(() => showToast('Failed to load incidents', 'error'))
      .finally(() => setLoading(false));
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [filterStatus, filterType]);

  const handleUpdateStatus = async () => {
    if (!selected || !statusForm.resolution_status) return;
    setSaving(true);
    try {
      await apiClient.patch(`/incidents/${selected.id}/status`, statusForm);
      showToast('Incident status updated', 'success');
      setSelected(null);
      setStatusForm({ resolution_status: '', resolution_notes: '' });
      load();
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || 'Failed to update status', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Incident Reports</h1>
          <p className="text-gray-500 text-sm mt-1">{total} total incidents — breakdowns, accidents, fuel shortages, delays, road blockages</p>
        </div>
        <button onClick={load} className="px-4 py-2 bg-blue-600 text-white rounded-lg text-sm hover:bg-blue-700 transition">
          Refresh
        </button>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg border p-4 flex flex-wrap gap-3">
        <select
          value={filterStatus}
          onChange={e => setFilterStatus(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm"
        >
          <option value="">All Statuses</option>
          <option value="reported">Reported</option>
          <option value="under_review">Under Review</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
        </select>
        <select
          value={filterType}
          onChange={e => setFilterType(e.target.value)}
          className="border rounded px-3 py-1.5 text-sm"
        >
          <option value="">All Types</option>
          <option value="accident">Accident</option>
          <option value="breakdown">Breakdown</option>
          <option value="medical">Medical Emergency</option>
          <option value="road_hazard">Road Hazard</option>
          <option value="patient_behavior">Patient Behavior</option>
          <option value="other">Other</option>
        </select>
        <button
          onClick={() => { setFilterStatus(''); setFilterType(''); }}
          className="px-3 py-1.5 text-sm text-gray-500 border rounded hover:text-gray-700"
        >
          Clear
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-40 text-gray-500">Loading...</div>
        ) : incidents.length === 0 ? (
          <div className="flex items-center justify-center h-40 text-gray-400">No incident reports found</div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-gray-50 border-b">
              <tr>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">ID</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Type</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Severity</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Driver</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Ambulance</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Description</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Reported At</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Status</th>
                <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {incidents.map(inc => (
                <tr key={inc.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-gray-500">#{inc.id}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{TYPE_LABELS[inc.incidentType] || inc.incidentType}</td>
                  <td className="px-4 py-3">
                    {inc.severity && (
                      <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${SEVERITY_COLORS[inc.severity] || 'bg-gray-100'}`}>
                        {inc.severity}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">{inc.driverName}</td>
                  <td className="px-4 py-3 font-mono">{inc.ambulancePlate}</td>
                  <td className="px-4 py-3 max-w-[200px] truncate" title={inc.description}>{inc.description}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-gray-500">{new Date(inc.incidentTime).toLocaleString()}</td>
                  <td className="px-4 py-3">
                    <span className={`px-2 py-0.5 rounded text-xs font-medium ${STATUS_COLORS[inc.resolutionStatus] || 'bg-gray-100'}`}>
                      {inc.resolutionStatus.replace('_', ' ')}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {inc.resolutionStatus !== 'closed' && (
                      <button
                        onClick={() => { setSelected(inc); setStatusForm({ resolution_status: inc.resolutionStatus, resolution_notes: inc.resolutionNotes || '' }); }}
                        className="px-2 py-1 text-xs bg-blue-50 text-blue-700 rounded hover:bg-blue-100"
                      >
                        Update
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* Update Status Modal */}
      <Modal
        isOpen={!!selected}
        onClose={() => { setSelected(null); setStatusForm({ resolution_status: '', resolution_notes: '' }); }}
        title={`Update Incident #${selected?.id}`}
      >
        <div className="space-y-4">
          <div>
            <div className="text-sm font-medium text-gray-500">Type</div>
            <div className="mt-1">{selected && (TYPE_LABELS[selected.incidentType] || selected.incidentType)}</div>
          </div>
          <div>
            <div className="text-sm font-medium text-gray-500">Description</div>
            <div className="mt-1 text-sm text-gray-700">{selected?.description}</div>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Resolution Status</label>
            <select
              value={statusForm.resolution_status}
              onChange={e => setStatusForm(f => ({ ...f, resolution_status: e.target.value }))}
              className="w-full border rounded-lg px-3 py-2 text-sm"
            >
              <option value="reported">Reported</option>
              <option value="under_review">Under Review</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Resolution Notes</label>
            <textarea
              className="w-full border rounded-lg p-3 text-sm h-20 resize-none"
              placeholder="Notes on resolution..."
              value={statusForm.resolution_notes}
              onChange={e => setStatusForm(f => ({ ...f, resolution_notes: e.target.value }))}
            />
          </div>
          <div className="flex gap-3 justify-end">
            <Button variant="secondary" onClick={() => setSelected(null)}>Cancel</Button>
            <Button onClick={handleUpdateStatus} loading={saving}>Save Status</Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default IncidentReportsPage;
