/**
 * AMBULINK Driver Detail Page
 */

import React, { useEffect, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import Button from '@/components/ui/Button';
import MetricCard from '@/components/data/MetricCard';
import apiClient from '@/services/apiClient';
import { formatPhone } from '@/utils/formatters';

const DriverDetailPage: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [driver, setDriver] = useState<any>(null);
  const [performance, setPerformance] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (id) {
      fetchDriver();
      fetchPerformance();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const fetchDriver = async () => {
    try {
      const response = await apiClient.get(`/users/${id}`);
      setDriver(response.data.data.user);
    } catch (error) {
      console.error('Failed to fetch driver:', error);
    } finally {
      setLoading(false);
    }
  };

  const fetchPerformance = async () => {
    try {
      const response = await apiClient.get(`/reports/driver-performance/${id}`);
      setPerformance(response.data.data);
    } catch (error) {
      console.error('Failed to fetch performance:', error);
    }
  };

  if (loading) {
    return <div className="text-center py-12">Loading...</div>;
  }

  if (!driver) {
    return <div className="text-center py-12">Driver not found</div>;
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">{driver.fullName}</h1>
        <Button variant="secondary" onClick={() => navigate('/drivers')}>
          Back
        </Button>
      </div>

      {/* Driver Profile */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Driver Profile</h2>
        <div className="grid grid-cols-2 gap-4">
          <div>
            <div className="text-sm text-gray-600">Phone</div>
            <div className="font-medium">{formatPhone(driver.phone)}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Status</div>
            <div className="font-medium capitalize">{driver.status || 'N/A'}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">National ID</div>
            <div className="font-medium">{driver.nationalId || 'N/A'}</div>
          </div>
          <div>
            <div className="text-sm text-gray-600">Emergency Contact</div>
            <div className="font-medium">{driver.emergencyContactPhone || 'N/A'}</div>
          </div>
        </div>
      </div>

      {/* Performance KPIs */}
      {performance && (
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
            title="Avg Response Time"
            value={performance.avgAcceptanceTimeS ? `${Math.round(performance.avgAcceptanceTimeS / 60)} min` : 'N/A'}
            icon="⏱️"
            color="info"
          />
        </div>
      )}
    </div>
  );
};

export default DriverDetailPage;
