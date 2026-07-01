/**
 * AMBULINK Dispatch Report Page
 */

import React, { useState, useEffect } from 'react';
import MetricCard from '@/components/data/MetricCard';
import DataTable from '@/components/data/DataTable';
import Button from '@/components/ui/Button';
import apiClient from '@/services/apiClient';
import { exportToCSV } from '@/services/exportService';
import { formatDate, formatDuration } from '@/utils/formatters';

const DispatchReportPage: React.FC = () => {
  const [metrics, setMetrics] = useState<any>(null);
  const [requests, setRequests] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    fetchReport();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate]);

  const fetchReport = async () => {
    setLoading(true);
    try {
      const [metricsRes, requestsRes] = await Promise.all([
        apiClient.get('/reports/dispatch-metrics', { params: { startDate: startDate || undefined, endDate: endDate || undefined } }),
        apiClient.get('/requests', { params: { limit: 100, ...(startDate ? { startDate } : {}), ...(endDate ? { endDate } : {}) } }),
      ]);
      const d = metricsRes.data.data;
      setMetrics({
        total:           d.totalRequests      || 0,
        completed:       d.completedRequests  || 0,
        avgResponseTime: d.avgResponseTimeS   || 0,
        slaPercentage:   d.slaCompliancePct   || 0,
      });
      setRequests(requestsRes.data.data.requests || []);
    } catch (error) {
      console.error('Failed to fetch report:', error);
    } finally {
      setLoading(false);
    }
  };

  const handleExport = () => {
    exportToCSV(requests, `dispatch-report-${new Date().toISOString().split('T')[0]}`);
  };

  const columns = [
    { key: 'id', label: 'ID', render: (value: number) => `#${value}` },
    { key: 'emergencyType', label: 'Type' },
    { key: 'status', label: 'Status' },
    { key: 'createdAt', label: 'Date', render: (value: string) => formatDate(value, 'PP') },
    {
      key: 'responseTimeS',
      label: 'Response Time',
      render: (value: number) => value ? formatDuration(value) : 'N/A',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Dispatch Report</h1>
        <Button variant="primary" onClick={handleExport}>
          Export CSV
        </Button>
      </div>

      {/* Date Range Filter */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md"
            />
          </div>
        </div>
      </div>

      {/* Metrics */}
      {metrics && (
        <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
          <MetricCard title="Total Requests" value={metrics.total || 0} icon="📊" color="primary" />
          <MetricCard title="Completed" value={metrics.completed || 0} icon="✅" color="success" />
          <MetricCard
            title="Avg Response Time"
            value={formatDuration(metrics.avgResponseTime || 0)}
            icon="⏱️"
            color="info"
          />
          <MetricCard
            title="SLA %"
            value={`${metrics.slaPercentage || 0}%`}
            icon="📈"
            color={metrics.slaPercentage >= 95 ? 'success' : 'warning'}
          />
        </div>
      )}

      {/* Requests Table */}
      <DataTable columns={columns} data={requests} loading={loading} />
    </div>
  );
};

export default DispatchReportPage;
