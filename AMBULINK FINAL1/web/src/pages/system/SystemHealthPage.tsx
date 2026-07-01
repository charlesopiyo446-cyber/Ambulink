import React, { useEffect, useState, useCallback } from 'react';
import apiClient from '@/services/apiClient';
import Button from '@/components/ui/Button';

interface ServiceStatus {
  status: 'ok' | 'error' | 'unknown';
  latency?: number;
  message?: string;
}

interface HealthData {
  status: string;
  timestamp: string;
  services: {
    mysql:      ServiceStatus;
    redis:      ServiceStatus;
    firebase:   ServiceStatus;
    googleMaps: ServiceStatus;
  };
}

const StatusDot: React.FC<{ status: string }> = ({ status }) => {
  const color = status === 'ok' ? 'bg-green-500' : status === 'error' ? 'bg-red-500' : 'bg-gray-400';
  return <span className={`inline-block w-3 h-3 rounded-full ${color} mr-2`} />;
};

const ServiceCard: React.FC<{ name: string; icon: string; info: ServiceStatus }> = ({ name, icon, info }) => {
  const borderColor = info.status === 'ok' ? 'border-green-200' : info.status === 'error' ? 'border-red-200' : 'border-gray-200';
  const bgColor     = info.status === 'ok' ? 'bg-green-50'     : info.status === 'error' ? 'bg-red-50'     : 'bg-gray-50';
  return (
    <div className={`rounded-lg border-2 ${borderColor} ${bgColor} p-5`}>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center">
          <span className="text-2xl mr-2">{icon}</span>
          <span className="font-semibold text-gray-800">{name}</span>
        </div>
        <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wide
          ${info.status === 'ok' ? 'bg-green-100 text-green-700' : info.status === 'error' ? 'bg-red-100 text-red-700' : 'bg-gray-100 text-gray-600'}`}>
          {info.status === 'ok' ? 'Online' : info.status === 'error' ? 'Error' : 'Unknown'}
        </span>
      </div>
      {info.latency !== undefined && (
        <p className="text-sm text-gray-600">Latency: <strong>{info.latency} ms</strong></p>
      )}
      {info.message && (
        <p className="text-xs text-red-600 mt-1 truncate" title={info.message}>{info.message}</p>
      )}
    </div>
  );
};

const SystemHealthPage: React.FC = () => {
  const [health,        setHealth]        = useState<HealthData | null>(null);
  const [loading,       setLoading]       = useState(true);
  const [lastRefreshed, setLastRefreshed] = useState<Date | null>(null);

  const fetchHealth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/health/detailed');
      setHealth(res.data.data);
      setLastRefreshed(new Date());
    } catch (err: any) {
      setHealth(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchHealth();
    const interval = setInterval(fetchHealth, 30000);
    return () => clearInterval(interval);
  }, [fetchHealth]);

  const services = health?.services;
  const allOk = services && Object.values(services).every(s => s.status === 'ok');

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">System Health</h1>
          {lastRefreshed && (
            <p className="text-sm text-gray-500 mt-1">
              Last checked: {lastRefreshed.toLocaleTimeString()} &nbsp;·&nbsp; Auto-refreshes every 30 s
            </p>
          )}
        </div>
        <Button variant="secondary" onClick={fetchHealth} loading={loading}>
          Refresh Now
        </Button>
      </div>

      {/* Overall status banner */}
      <div className={`rounded-lg p-4 flex items-center space-x-3
        ${loading ? 'bg-gray-100' : allOk ? 'bg-green-50 border border-green-200' : 'bg-red-50 border border-red-200'}`}>
        {loading ? (
          <span className="text-gray-500">Checking services…</span>
        ) : allOk ? (
          <>
            <span className="text-2xl">✅</span>
            <span className="font-semibold text-green-700">All systems operational</span>
          </>
        ) : (
          <>
            <span className="text-2xl">⚠️</span>
            <span className="font-semibold text-red-700">One or more services have issues — check below</span>
          </>
        )}
      </div>

      {/* Service cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <ServiceCard
          name="MySQL Database"
          icon="🗄️"
          info={services?.mysql || { status: 'unknown' }}
        />
        <ServiceCard
          name="Redis Cache"
          icon="⚡"
          info={services?.redis || { status: 'unknown' }}
        />
        <ServiceCard
          name="Firebase (RTDB + FCM)"
          icon="🔥"
          info={services?.firebase || { status: 'unknown' }}
        />
        <ServiceCard
          name="Google Maps API"
          icon="🗺️"
          info={services?.googleMaps || { status: 'unknown' }}
        />
      </div>

      {/* Backend summary */}
      {health && (
        <div className="bg-white rounded-lg shadow p-5">
          <h2 className="font-semibold text-gray-800 mb-3">Backend Details</h2>
          <div className="grid grid-cols-2 gap-y-2 text-sm">
            <span className="text-gray-500">Overall Status</span>
            <span className="flex items-center">
              <StatusDot status={health.status} />
              <span className="capitalize font-medium">{health.status}</span>
            </span>
            <span className="text-gray-500">Server Timestamp</span>
            <span>{new Date(health.timestamp).toLocaleString()}</span>
            <span className="text-gray-500">Backend URL</span>
            <span className="font-mono text-xs">{import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1'}</span>
          </div>
        </div>
      )}
    </div>
  );
};

export default SystemHealthPage;
