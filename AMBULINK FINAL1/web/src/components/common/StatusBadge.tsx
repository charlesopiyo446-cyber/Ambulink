/**
 * AMBULINK Status Badge Component
 * Reusable status badge with proper color mapping
 */

import React from 'react';

interface StatusBadgeProps {
  status: string;
  type?: 'request' | 'ambulance';
}

const StatusBadge: React.FC<StatusBadgeProps> = ({ status, type = 'request' }) => {
  const getStatusClasses = () => {
    if (type === 'request') {
      const requestColors: Record<string, string> = {
        pending: 'bg-yellow-100 text-yellow-800',
        accepted: 'bg-blue-100 text-blue-800',
        en_route: 'bg-blue-100 text-blue-800',
        on_scene: 'bg-purple-100 text-purple-800',
        transporting: 'bg-indigo-100 text-indigo-800',
        completed: 'bg-green-100 text-green-800',
        cancelled: 'bg-red-100 text-red-800',
        declined: 'bg-gray-100 text-gray-800',
      };
      return requestColors[status] || 'bg-gray-100 text-gray-800';
    } else {
      const ambulanceColors: Record<string, string> = {
        available: 'bg-green-100 text-green-800',
        en_route: 'bg-blue-100 text-blue-800',
        transporting: 'bg-purple-100 text-purple-800',
        maintenance: 'bg-orange-100 text-orange-800',
        offline: 'bg-gray-100 text-gray-800',
      };
      return ambulanceColors[status] || 'bg-gray-100 text-gray-800';
    }
  };

  return (
    <span className={`px-3 py-1 rounded-full text-xs font-medium capitalize ${getStatusClasses()}`}>
      {status.replace('_', ' ')}
    </span>
  );
};

export default StatusBadge;
