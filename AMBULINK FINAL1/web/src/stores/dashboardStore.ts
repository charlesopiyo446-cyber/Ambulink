/**
 * AMBULINK Dashboard Store
 * Dashboard metrics and live data state management
 */

import { create } from 'zustand';
import apiClient from '@/services/apiClient';

interface DashboardMetrics {
  pendingRequests: number;
  activeTrips: number;
  availableAmbulances: number;
  slaPercentageToday: number;
  avgResponseTime: number;
  totalRequestsToday: number;
}

interface LiveRequest {
  id: number;
  status: string;
  emergencyType: string;
  createdAt: string;
  distance?: number;
}

interface FleetStatus {
  available: number;
  en_route: number;
  transporting: number;
  maintenance: number;
  offline: number;
}

interface DashboardState {
  metrics: DashboardMetrics | null;
  liveRequests: LiveRequest[];
  fleetStatus: FleetStatus | null;
  loading: boolean;
  error: string | null;
  
  // Actions
  fetchMetrics: () => Promise<void>;
  updateLiveData: (data: any) => void;
  incrementPendingRequests: () => void;
}

export const useDashboardStore = create<DashboardState>((set) => ({
  metrics: null,
  liveRequests: [],
  fleetStatus: null,
  loading: false,
  error: null,

  fetchMetrics: async () => {
    set({ loading: true, error: null });
    try {
      const response = await apiClient.get('/reports/dashboard');
      const data = response.data.data;

      set({
        metrics: {
          pendingRequests: data.pendingRequests || 0,
          activeTrips: data.activeTrips || 0,
          availableAmbulances: data.availableAmbulances || 0,
          slaPercentageToday: data.slaPercentageToday || 0,
          avgResponseTime: data.avgResponseTime || 0,
          totalRequestsToday: data.totalRequestsToday || 0,
        },
        fleetStatus: data.fleetStatus || null,
        liveRequests: data.recentRequests || [],
        loading: false,
      });
    } catch (error: any) {
      set({
        error: error.message || 'Failed to fetch metrics',
        loading: false,
      });
    }
  },

  updateLiveData: (data: any) => {
    set((state) => ({
      liveRequests: [data, ...state.liveRequests].slice(0, 10),
    }));
  },

  incrementPendingRequests: () => {
    set((state) => ({
      metrics: state.metrics
        ? {
            ...state.metrics,
            pendingRequests: state.metrics.pendingRequests + 1,
          }
        : null,
    }));
  },
}));
