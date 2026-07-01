import {create} from 'zustand';
import apiClient from '@/services/apiClient';

export interface Deployment {
  id: number;
  driverId: number;
  driverName: string;
  driverPhone: string;
  ambulanceId: number;
  plateNumber: string;
  model?: string;
  tenantId: number;
  deployedBy?: number;
  deploymentSource: 'self' | 'fleet_manager' | 'admin';
  deployedAt: string;
  lastGpsAt?: string;
  notes?: string;
  tenantName?: string;
}

interface DeploymentState {
  deployments: Deployment[];
  loading: boolean;
  actionLoading: boolean;
  error: string | null;

  fetchDeployments: () => Promise<void>;
  deployDriver: (payload: {
    driverId: number;
    ambulanceId: number;
    notes?: string;
  }) => Promise<void>;
  undeployDriver: (deploymentId: number) => Promise<void>;
  clearError: () => void;
}

export const useDeploymentStore = create<DeploymentState>((set, get) => ({
  deployments: [],
  loading: false,
  actionLoading: false,
  error: null,

  fetchDeployments: async () => {
    set({loading: true, error: null});
    try {
      const res = await apiClient.get('/deployment/active');
      set({deployments: res.data.data.deployments || [], loading: false});
    } catch (e: any) {
      set({error: e.message || 'Failed to load deployments', loading: false});
    }
  },

  deployDriver: async (payload) => {
    set({actionLoading: true, error: null});
    try {
      await apiClient.post('/deployment/deploy/managed', payload);
      await get().fetchDeployments();
      set({actionLoading: false});
    } catch (e: any) {
      const msg = e.message || 'Deployment failed';
      set({error: msg, actionLoading: false});
      throw new Error(msg);
    }
  },

  undeployDriver: async (deploymentId) => {
    set({actionLoading: true, error: null});
    try {
      await apiClient.post('/deployment/undeploy', {deploymentId});
      set((state) => ({
        deployments: state.deployments.filter((d) => d.id !== deploymentId),
        actionLoading: false,
      }));
    } catch (e: any) {
      const msg = e.message || 'Undeploy failed';
      set({error: msg, actionLoading: false});
      throw new Error(msg);
    }
  },

  clearError: () => set({error: null}),
}));
