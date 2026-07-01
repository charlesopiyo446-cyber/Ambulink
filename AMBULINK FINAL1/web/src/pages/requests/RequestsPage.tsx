/**
 * AMBULINK Requests Page
 * View and manage dispatch requests
 */

import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useRequestStore } from '@/stores/requestStore';
import DataTable from '@/components/data/DataTable';
import Button from '@/components/ui/Button';
import { showToast } from '@/components/ui/Toast';
import { formatDate } from '@/utils/formatters';

const RequestsPage: React.FC = () => {
  const navigate = useNavigate();
  const { requests, pagination, loading, fetchRequests, acceptRequest, setFilters, setPage } = useRequestStore();
  const [activeTab, setActiveTab] = useState<'pending' | 'active' | 'history'>('pending');

  useEffect(() => {
    const statusMap = {
      pending: 'pending',
      active: 'accepted,en_route,on_scene,transporting',
      history: 'completed,cancelled',
    };
    
    setFilters({ status: statusMap[activeTab] });
    fetchRequests();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeTab]);

  const handleAccept = async (id: number) => {
    try {
      await acceptRequest(id, {});
      showToast('Request accepted successfully', 'success');
    } catch (error: any) {
      showToast(error.message || 'Failed to accept request', 'error');
    }
  };

  const getStatusColor = (status: string) => {
    const colorMap: Record<string, string> = {
      pending: 'bg-yellow-100 text-yellow-800',
      accepted: 'bg-blue-100 text-blue-800',
      en_route: 'bg-blue-100 text-blue-800',
      on_scene: 'bg-purple-100 text-purple-800',
      transporting: 'bg-indigo-100 text-indigo-800',
      completed: 'bg-green-100 text-green-800',
      cancelled: 'bg-red-100 text-red-800',
      declined: 'bg-gray-100 text-gray-800',
    };
    return colorMap[status] || 'bg-gray-100 text-gray-800';
  };

  const columns = [
    {
      key: 'id',
      label: 'ID',
      render: (value: number) => `#${value}`,
    },
    {
      key: 'emergencyType',
      label: 'Type',
      render: (value: string) => (
        <span className="capitalize">{value || 'N/A'}</span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      render: (value: string) => (
        <span className={`px-3 py-1 rounded-full text-xs font-medium ${getStatusColor(value)}`}>
          {value}
        </span>
      ),
    },
    {
      key: 'sceneAddress',
      label: 'Location',
      render: (value: string, row: any) => value || `${row.sceneLat}, ${row.sceneLng}`,
    },
    {
      key: 'createdAt',
      label: 'Time',
      render: (value: string) => formatDate(value, 'PPp'),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (_: any, row: any) => (
        <div className="flex space-x-2">
          <Button
            size="sm"
            variant="secondary"
            onClick={() => navigate(`/requests/${row.id}`)}
          >
            View
          </Button>
          {activeTab === 'pending' && (
            <Button
              size="sm"
              variant="primary"
              onClick={() => handleAccept(row.id)}
            >
              Accept
            </Button>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Requests</h1>
        <p className="text-gray-600">Manage dispatch requests</p>
      </div>

      {/* Tabs */}
      <div className="border-b border-gray-200">
        <nav className="-mb-px flex space-x-8">
          {(['pending', 'active', 'history'] as const).map((tab) => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`
                py-4 px-1 border-b-2 font-medium text-sm capitalize
                ${
                  activeTab === tab
                    ? 'border-primary text-primary'
                    : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
                }
              `}
            >
              {tab}
            </button>
          ))}
        </nav>
      </div>

      {/* Table */}
      <DataTable
        columns={columns}
        data={requests}
        pagination={pagination}
        loading={loading}
        onPageChange={setPage}
      />
    </div>
  );
};

export default RequestsPage;
