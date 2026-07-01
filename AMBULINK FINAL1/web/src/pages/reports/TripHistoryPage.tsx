/**
 * AMBULINK Trip History Page
 */

import React, { useState, useEffect } from 'react';
import DataTable from '@/components/data/DataTable';
import apiClient from '@/services/apiClient';
import { formatDate, formatDuration } from '@/utils/formatters';

const TripHistoryPage: React.FC = () => {
  const [trips, setTrips] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchTrips();
  }, []);

  const fetchTrips = async () => {
    setLoading(true);
    try {
      const response = await apiClient.get('/requests', {
        params: { status: 'completed' },
      });
      setTrips(response.data.data.requests || []);
    } catch (error) {
      console.error('Failed to fetch trips:', error);
    } finally {
      setLoading(false);
    }
  };

  const columns = [
    { key: 'id', label: 'Trip ID', render: (value: number) => `#${value}` },
    { key: 'emergencyType', label: 'Type' },
    { key: 'createdAt', label: 'Date', render: (value: string) => formatDate(value, 'PP') },
    {
      key: 'responseTimeS',
      label: 'Response Time',
      render: (value: number) => value ? formatDuration(value) : 'N/A',
    },
    { key: 'sceneAddress', label: 'Location' },
  ];

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Trip History</h1>
      <DataTable columns={columns} data={trips} loading={loading} />
    </div>
  );
};

export default TripHistoryPage;
