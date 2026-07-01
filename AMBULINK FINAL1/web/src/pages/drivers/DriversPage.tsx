/**
 * AMBULINK Drivers Page
 * Driver management
 */

import React, { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useFleetStore } from '@/stores/fleetStore';
import DataTable from '@/components/data/DataTable';
import Button from '@/components/ui/Button';
import { formatPhone } from '@/utils/formatters';

const DriversPage: React.FC = () => {
  const navigate = useNavigate();
  const { drivers, loading, fetchDrivers } = useFleetStore();

  useEffect(() => {
    fetchDrivers();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const columns = [
    { key: 'fullName', label: 'Name' },
    { key: 'phone', label: 'Phone', render: (value: string) => formatPhone(value) },
    {
      key: 'isActive',
      label: 'Status',
      render: (value: boolean) => (
        <span className={`px-3 py-1 rounded-full text-xs font-medium ${value ? 'bg-green-100 text-green-800' : 'bg-gray-100 text-gray-800'}`}>
          {value ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    { key: 'isVerified', label: 'Verified', render: (value: boolean) => value ? '✓' : '—' },
    {
      key: 'actions',
      label: '',
      render: (_: any, row: any) => (
        <Button size="sm" variant="secondary" onClick={() => navigate(`/drivers/${row.id}`)}>View</Button>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Drivers</h1>
          <p className="text-gray-600">Manage drivers</p>
        </div>
        <Button variant="primary" onClick={() => navigate('/management/users')}>Manage Users</Button>
      </div>

      <DataTable columns={columns} data={drivers} loading={loading} />
    </div>
  );
};

export default DriversPage;
