import React, { useState, useEffect } from 'react';
import DataTable from '@/components/data/DataTable';
import apiClient from '@/services/apiClient';
import { formatDuration } from '@/utils/formatters';

const SLAReportPage: React.FC = () => {
  const [violations, setViolations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchViolations(); }, []);

  const fetchViolations = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/reports/sla-violations');
      const raw = response.data.data;
      setViolations(Array.isArray(raw) ? raw : []);
    } catch (error) {
      console.error('Failed to fetch SLA violations:', error);
    } finally {
      setLoading(false);
    }
  };

  const severityColor = (s: string) => ({
    critical: 'bg-red-100 text-red-800',
    high: 'bg-orange-100 text-orange-800',
    medium: 'bg-yellow-100 text-yellow-800',
    low: 'bg-blue-100 text-blue-800',
  }[s?.toLowerCase()] || 'bg-gray-100 text-gray-800');

  const columns = [
    { key: 'violationType', label: 'Type' },
    {
      key: 'severity',
      label: 'Severity',
      render: (v: string) => (
        <span className={`px-3 py-1 rounded-full text-xs font-medium capitalize ${severityColor(v)}`}>{v}</span>
      ),
    },
    { key: 'count', label: 'Count' },
    {
      key: 'avgResponseTimeS',
      label: 'Avg Response Time',
      render: (v: number) => v ? formatDuration(Math.round(v)) : 'N/A',
    },
  ];

  const highCount = violations.filter(v => v.severity?.toLowerCase() === 'high' || v.severity?.toLowerCase() === 'critical').length;
  const mediumCount = violations.filter(v => v.severity?.toLowerCase() === 'medium').length;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">SLA Violations</h1>

      <div className="bg-white rounded-lg shadow p-6">
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <div className="text-2xl font-bold text-red-600">{violations.length}</div>
            <div className="text-sm text-gray-600">Violation Types</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-orange-600">{highCount}</div>
            <div className="text-sm text-gray-600">High / Critical</div>
          </div>
          <div>
            <div className="text-2xl font-bold text-yellow-600">{mediumCount}</div>
            <div className="text-sm text-gray-600">Medium</div>
          </div>
        </div>
      </div>

      <DataTable columns={columns} data={violations} loading={loading} />
    </div>
  );
};

export default SLAReportPage;
