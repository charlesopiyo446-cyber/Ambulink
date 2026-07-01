/**
 * AMBULINK Driver Performance Report Page
 */

import React, { useState, useEffect } from 'react';
import MetricCard from '@/components/data/MetricCard';
import apiClient from '@/services/apiClient';
import { formatDuration } from '@/utils/formatters';

const DriverPerformancePage: React.FC = () => {
  const [drivers, setDrivers] = useState<any[]>([]);
  const [selectedDriver, setSelectedDriver] = useState('');
  const [performance, setPerformance] = useState<any>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    fetchDrivers();
  }, []);

  useEffect(() => {
    if (selectedDriver) {
      fetchPerformance();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedDriver]);

  const fetchDrivers = async () => {
    try {
      const response = await apiClient.get('/users', { params: { role: 'driver' } });
      setDrivers(response.data.data.users || []);
    } catch (error) {
      console.error('Failed to fetch drivers:', error);
    }
  };

  const fetchPerformance = async () => {
    setPerformance(null);
    setLoading(true);
    try {
      const response = await apiClient.get(`/reports/driver-performance/${selectedDriver}`);
      setPerformance(response.data.data);
    } catch (error) {
      console.error('Failed to fetch performance:', error);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Driver Performance</h1>

      {/* Driver Selector */}
      <div className="bg-white rounded-lg shadow p-6">
        <label className="block text-sm font-medium text-gray-700 mb-2">Select Driver</label>
        <select
          value={selectedDriver}
          onChange={(e) => setSelectedDriver(e.target.value)}
          className="w-full px-3 py-2 border border-gray-300 rounded-md"
        >
          <option value="">-- Select a driver --</option>
          {drivers.map((driver) => (
            <option key={driver.id} value={driver.id}>
              {driver.fullName}
            </option>
          ))}
        </select>
      </div>

      {/* Performance Metrics */}
      {performance && !loading && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <MetricCard
            title="Total Assignments"
            value={performance.totalAssignments || 0}
            icon="🚑"
            color="primary"
          />
          <MetricCard
            title="Acceptance Rate"
            value={`${performance.acceptanceRatePct || 0}%`}
            icon="✅"
            color="success"
          />
          <MetricCard
            title="Avg Accept Time"
            value={formatDuration(performance.avgAcceptanceTimeS || 0)}
            icon="⏱️"
            color="info"
          />
        </div>
      )}
    </div>
  );
};

export default DriverPerformancePage;
