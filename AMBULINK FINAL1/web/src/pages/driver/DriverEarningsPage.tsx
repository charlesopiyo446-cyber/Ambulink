import React, { useEffect, useState } from 'react';
import apiClient from '@/services/apiClient';

const DriverEarningsPage: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    apiClient.get('/reports/driver-earnings')
      .then(res => { const d = res.data?.data; setData(Array.isArray(d) ? d[0] : d); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div className="flex items-center justify-center h-64"><div className="animate-spin rounded-full h-10 w-10 border-b-2 border-primary" /></div>;

  const trips = data?.totalTrips ?? data?.total_trips ?? 0;
  const completed = data?.completedTrips ?? data?.completed_trips ?? 0;
  const earnings = Number(data?.estimatedEarnings ?? data?.estimated_earnings ?? 0);
  const avgDur = Number(data?.avgTripDurationS ?? data?.avg_trip_duration_s ?? 0);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">My Earnings</h1>
        <p className="text-gray-600 text-sm">Your trip performance and estimated earnings</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card label="Estimated Earnings" value={`${earnings.toLocaleString()} UGX`} accent="text-green-600" />
        <Card label="Total Trips" value={trips} />
        <Card label="Completed Trips" value={completed} />
        <Card label="Avg Trip Duration" value={avgDur ? `${Math.round(avgDur / 60)} min` : '—'} />
      </div>

      <div className="bg-white rounded-lg shadow p-6">
        <h2 className="font-semibold text-gray-900 mb-2">About earnings</h2>
        <p className="text-sm text-gray-600">
          Earnings are estimated from completed trips and your provider's rate card. Final payouts are
          released by your hospital admin after each trip is marked complete.
        </p>
      </div>
    </div>
  );
};

const Card: React.FC<{ label: string; value: any; accent?: string }> = ({ label, value, accent }) => (
  <div className="bg-white rounded-lg shadow p-5">
    <p className="text-sm text-gray-500">{label}</p>
    <p className={`text-2xl font-bold mt-1 ${accent || 'text-gray-900'}`}>{value}</p>
  </div>
);

export default DriverEarningsPage;
