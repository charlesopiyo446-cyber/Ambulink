/**
 * AMBULINK Reports Page
 * Analytics and reporting
 */

import React from 'react';
import { useNavigate } from 'react-router-dom';

const ReportsPage: React.FC = () => {
  const navigate = useNavigate();

  const reportTypes = [
    { id: 'dispatch', name: 'Dispatch Report', icon: '📊', description: 'Request metrics and performance' },
    { id: 'driver', name: 'Driver Performance', icon: '👨‍⚕️', description: 'Driver statistics and ratings' },
    { id: 'sla', name: 'SLA Report', icon: '⏱️', description: 'Service level violations' },
    { id: 'financial', name: 'Financial Report', icon: '💰', description: 'Revenue and payments' },
    { id: 'trip', name: 'Trip History', icon: '🚑', description: 'Completed trips log' },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Reports</h1>
        <p className="text-gray-600">Analytics and insights</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {reportTypes.map((report) => (
          <div
            key={report.id}
            className="bg-white rounded-lg shadow p-6 hover:shadow-lg transition-shadow cursor-pointer"
            onClick={() => navigate(`/reports/${report.id}`)}
          >
            <div className="text-4xl mb-4">{report.icon}</div>
            <h3 className="text-lg font-semibold text-gray-900 mb-2">{report.name}</h3>
            <p className="text-sm text-gray-600">{report.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

export default ReportsPage;
