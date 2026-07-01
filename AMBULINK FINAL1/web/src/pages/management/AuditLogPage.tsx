import React, { useEffect, useState } from 'react';
import apiClient from '@/services/apiClient';
import { showToast } from '@/components/ui/Toast';

interface AuditEntry {
  id: number;
  actor_id: number;
  actor_name?: string;
  actor_role: string;
  action: string;
  entity_type: string;
  entity_id: number;
  ip_address: string;
  timestamp: string;
  metadata?: any;
}

const ROLE_COLORS: Record<string, string> = {
  super_admin: 'bg-purple-100 text-purple-800',
  hospital_sysadmin: 'bg-blue-100 text-blue-800',
  hospital_admin: 'bg-cyan-100 text-cyan-800',
  fleet_manager: 'bg-green-100 text-green-800',
  driver: 'bg-yellow-100 text-yellow-800',
  client: 'bg-gray-100 text-gray-700',
};

const AuditLogPage: React.FC = () => {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ actor_role: '', action: '', start_date: '', end_date: '' });

  const LIMIT = 50;

  const load = (p = page) => {
    setLoading(true);
    const params: Record<string, any> = { page: p, limit: LIMIT };
    if (filters.actor_role) params.actor_role = filters.actor_role;
    if (filters.action) params.action = filters.action;
    if (filters.start_date) params.start_date = filters.start_date;
    if (filters.end_date) params.end_date = filters.end_date;

    apiClient.get('/reports/audit-log', { params })
      .then(res => {
        setLogs(res.data.data.logs || []);
        setTotal(res.data.data.total || 0);
      })
      .catch(() => showToast('Failed to load audit log', 'error'))
      .finally(() => setLoading(false));
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(1); setPage(1); }, [filters]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(page); }, [page]);

  const pages = Math.ceil(total / LIMIT);

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Audit Log</h1>
          <p className="text-gray-500 text-sm mt-1">Complete tamper-evident action history — {total.toLocaleString()} total entries</p>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-lg border p-4 flex flex-wrap gap-3">
        <select
          value={filters.actor_role}
          onChange={e => setFilters(f => ({ ...f, actor_role: e.target.value }))}
          className="border rounded px-3 py-1.5 text-sm"
        >
          <option value="">All Roles</option>
          <option value="super_admin">Super Admin</option>
          <option value="hospital_sysadmin">Sysadmin</option>
          <option value="hospital_admin">Dispatcher</option>
          <option value="fleet_manager">Fleet Manager</option>
          <option value="driver">Driver</option>
          <option value="client">Client</option>
        </select>
        <input
          type="text"
          placeholder="Filter by action..."
          value={filters.action}
          onChange={e => setFilters(f => ({ ...f, action: e.target.value }))}
          className="border rounded px-3 py-1.5 text-sm w-52"
        />
        <input
          type="date"
          value={filters.start_date}
          onChange={e => setFilters(f => ({ ...f, start_date: e.target.value }))}
          className="border rounded px-3 py-1.5 text-sm"
        />
        <span className="self-center text-gray-400 text-sm">to</span>
        <input
          type="date"
          value={filters.end_date}
          onChange={e => setFilters(f => ({ ...f, end_date: e.target.value }))}
          className="border rounded px-3 py-1.5 text-sm"
        />
        <button
          onClick={() => setFilters({ actor_role: '', action: '', start_date: '', end_date: '' })}
          className="px-3 py-1.5 text-sm text-gray-500 hover:text-gray-700 border rounded"
        >
          Clear
        </button>
      </div>

      {/* Table */}
      <div className="bg-white rounded-lg border shadow-sm overflow-hidden">
        {loading ? (
          <div className="flex items-center justify-center h-40 text-gray-500">Loading...</div>
        ) : logs.length === 0 ? (
          <div className="flex items-center justify-center h-40 text-gray-400">No audit entries found</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-gray-50 border-b">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Timestamp</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Actor</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Role</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Action</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">Target</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase">IP Address</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {logs.map(log => (
                  <tr key={log.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <div className="font-medium">{log.actor_name || `ID ${log.actor_id}`}</div>
                    </td>
                    <td className="px-4 py-3">
                      <span className={`px-2 py-0.5 rounded text-xs font-medium capitalize ${ROLE_COLORS[log.actor_role] || 'bg-gray-100 text-gray-700'}`}>
                        {log.actor_role?.replace(/_/g, ' ')}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <code className="text-xs bg-gray-100 px-2 py-0.5 rounded font-mono">{log.action}</code>
                    </td>
                    <td className="px-4 py-3 text-gray-500">
                      {log.entity_type} #{log.entity_id}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-gray-400">{log.ip_address || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Pagination */}
      {pages > 1 && (
        <div className="flex items-center justify-between">
          <div className="text-sm text-gray-500">
            Showing {((page - 1) * LIMIT) + 1}–{Math.min(page * LIMIT, total)} of {total.toLocaleString()}
          </div>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(p => Math.max(1, p - 1))}
              disabled={page === 1}
              className="px-3 py-1 border rounded text-sm disabled:opacity-40"
            >
              Previous
            </button>
            <span className="px-3 py-1 text-sm">{page} / {pages}</span>
            <button
              onClick={() => setPage(p => Math.min(pages, p + 1))}
              disabled={page === pages}
              className="px-3 py-1 border rounded text-sm disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default AuditLogPage;
