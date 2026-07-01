import React, { useState, useEffect } from 'react';
import MetricCard from '@/components/data/MetricCard';
import DataTable from '@/components/data/DataTable';
import Button from '@/components/ui/Button';
import apiClient from '@/services/apiClient';
import { formatCurrency, formatDuration } from '@/utils/formatters';
import { exportToCSV } from '@/services/exportService';

const FinancialReportPage: React.FC = () => {
  const [earnings, setEarnings] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');

  useEffect(() => {
    fetchFinancialData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate]);

  const fetchFinancialData = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/reports/driver-earnings', {
        params: {
          startDate: startDate || undefined,
          endDate: endDate || undefined,
        },
      });
      setEarnings(res.data.data || []);
    } catch (error) {
      console.error('Failed to fetch financial data:', error);
    } finally {
      setLoading(false);
    }
  };

  const totalRevenue   = earnings.reduce((sum, r) => sum + (r.estimatedEarnings || 0), 0);
  const totalTrips     = earnings.reduce((sum, r) => sum + (r.totalTrips        || 0), 0);
  const completedTrips = earnings.reduce((sum, r) => sum + (r.completedTrips    || 0), 0);

  const columns = [
    { key: 'driverName', label: 'Driver' },
    { key: 'totalTrips', label: 'Total Trips' },
    { key: 'completedTrips', label: 'Completed' },
    {
      key: 'avgTripDurationS',
      label: 'Avg Duration',
      render: (v: number) => v ? formatDuration(Math.round(v)) : 'N/A',
    },
    {
      key: 'estimatedEarnings',
      label: 'Est. Earnings (UGX)',
      render: (v: number) => formatCurrency(v || 0),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">Financial Report</h1>
        <Button variant="primary" onClick={() => exportToCSV(earnings, `financial-report-${new Date().toISOString().split('T')[0]}`)}>
          Export CSV
        </Button>
      </div>

      {/* Date Range Filter */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Start Date</label>
            <input type="date" value={startDate} onChange={e => setStartDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">End Date</label>
            <input type="date" value={endDate} onChange={e => setEndDate(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" />
          </div>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <MetricCard title="Est. Total Revenue" value={formatCurrency(totalRevenue)} icon="💰" color="success" />
        <MetricCard title="Total Trips" value={totalTrips} icon="🚑" color="primary" />
        <MetricCard title="Completed Trips" value={completedTrips} icon="✅" color="info" />
      </div>

      {/* Earnings Table */}
      <DataTable columns={columns} data={earnings} loading={loading} />
    </div>
  );
};

export default FinancialReportPage;
