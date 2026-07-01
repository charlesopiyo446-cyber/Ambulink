/**
 * AMBULINK Dashboard Page
 * Main dashboard with KPIs and live data
 */

import React, { useEffect } from 'react';
import { useDashboardStore } from '@/stores/dashboardStore';
import { useRequestStore } from '@/stores/requestStore';
import MetricCard from '@/components/data/MetricCard';
import AvailabilityBanner from '@/components/data/AvailabilityBanner';
import { formatDuration, formatPercentage } from '@/utils/formatters';
import { POLLING_INTERVALS } from '@/utils/constants';

const DashboardPage: React.FC = () => {
  const { metrics, liveRequests, fleetStatus, fetchMetrics, loading } = useDashboardStore();
  const { fetchRequests } = useRequestStore();

  useEffect(() => {
    // Initial fetch
    fetchMetrics();
    fetchRequests({ status: 'pending' });

    // Poll for updates
    const interval = setInterval(() => {
      fetchMetrics();
    }, POLLING_INTERVALS.DASHBOARD_METRICS);

    return () => clearInterval(interval);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading && !metrics) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto"></div>
          <p className="mt-4 text-gray-600">Loading dashboard...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Life-safety readiness — RED when no admin is online to approve releases. */}
      <AvailabilityBanner />

      {/* Page Header */}
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Dashboard</h1>
        <p className="text-gray-600">Real-time overview of your ambulance dispatch system</p>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <MetricCard
          title="Pending Requests"
          value={metrics?.pendingRequests || 0}
          icon="🚨"
          color="warning"
        />
        <MetricCard
          title="Active Trips"
          value={metrics?.activeTrips || 0}
          icon="🚑"
          color="info"
        />
        <MetricCard
          title="Available Ambulances"
          value={metrics?.availableAmbulances || 0}
          icon="✅"
          color="success"
        />
        <MetricCard
          title="SLA Today"
          value={formatPercentage(metrics?.slaPercentageToday || 0)}
          icon="📊"
          color={
            (metrics?.slaPercentageToday || 0) >= 95
              ? 'success'
              : (metrics?.slaPercentageToday || 0) >= 80
              ? 'warning'
              : 'danger'
          }
        />
      </div>

      {/* Secondary Metrics */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <MetricCard
          title="Avg Response Time"
          value={formatDuration(metrics?.avgResponseTime || 0)}
          icon="⏱️"
          color="info"
        />
        <MetricCard
          title="Total Requests Today"
          value={metrics?.totalRequestsToday || 0}
          icon="📈"
          color="primary"
        />
      </div>

      {/* Live Request Feed */}
      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="text-lg font-semibold text-gray-900 mb-4">Recent Requests</h2>
        {liveRequests.length === 0 ? (
          <p className="text-gray-500 text-center py-8">No recent requests</p>
        ) : (
          <div className="space-y-3">
            {liveRequests.map((request) => (
              <div
                key={request.id}
                className="flex items-center justify-between p-4 bg-gray-50 rounded-lg hover:bg-gray-100 transition-colors"
              >
                <div>
                  <div className="font-medium text-gray-900">
                    Request #{request.id}
                  </div>
                  <div className="text-sm text-gray-600">
                    {request.emergencyType} • {request.status}
                  </div>
                </div>
                <div className="text-sm text-gray-500">
                  {new Date(request.createdAt).toLocaleTimeString()}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Fleet Status */}
      {fleetStatus && (
        <div className="bg-white rounded-lg shadow p-6">
          <h2 className="text-lg font-semibold text-gray-900 mb-4">Fleet Status</h2>
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <div className="text-center">
              <div className="text-2xl font-bold text-green-600">{fleetStatus.available}</div>
              <div className="text-sm text-gray-600">Available</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-blue-600">{fleetStatus.en_route}</div>
              <div className="text-sm text-gray-600">En Route</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-purple-600">{fleetStatus.transporting}</div>
              <div className="text-sm text-gray-600">Transporting</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-orange-600">{fleetStatus.maintenance}</div>
              <div className="text-sm text-gray-600">Maintenance</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-gray-600">{fleetStatus.offline}</div>
              <div className="text-sm text-gray-600">Offline</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default DashboardPage;
