/**
 * AMBULINK Fleet Store
 * Fleet and ambulance position management
 */

import { create } from 'zustand';
import apiClient from '@/services/apiClient';

interface Ambulance {
  id: number;
  tenantId: number;
  plateNumber: string;
  model?: string;
  status: string;
  currentDriverId?: number;
  isActive: boolean;
}

interface Driver {
  id: number;
  fullName: string;
  phone: string;
  role: string;
  status: string;
  ambulanceId?: number;
  isActive?: boolean;
  isVerified?: boolean;
}

interface AmbulancePosition {
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  ts: number;
  incident?: boolean;
  incidentSeverity?: string;
}

interface ClientPosition {
  lat: number;
  lng: number;
  ts: number;
}

interface RequestPin {
  id: number;
  sceneLat: number;
  sceneLng: number;
  requestType: string;
  emergencyType?: string;
  status: string;
  clientName?: string;
}

interface FleetState {
  ambulances: Ambulance[];
  drivers: Driver[];
  livePositions: Record<number, AmbulancePosition>;
  clientPositions: Record<number, ClientPosition>;
  requestPins: RequestPin[];
  loading: boolean;
  error: string | null;

  // Actions
  fetchFleet: () => Promise<void>;
  fetchDrivers: () => Promise<void>;
  fetchFleetLocations: () => Promise<void>;
  fetchRequestPins: () => Promise<void>;
  updatePosition: (ambulanceId: number, position: AmbulancePosition) => void;
  removePosition: (ambulanceId: number) => void;
  updateClientPosition: (clientId: number, position: ClientPosition) => void;
  updateAmbulanceStatus: (ambulanceId: number, status: string) => void;
  addAmbulance: (ambulance: Partial<Ambulance> & { plateNumber: string }) => Promise<void>;
  updateAmbulance: (id: number, data: Partial<Ambulance>) => Promise<void>;
  deleteAmbulance: (id: number) => Promise<void>;
}

export const useFleetStore = create<FleetState>((set) => ({
  ambulances: [],
  drivers: [],
  livePositions: {},
  clientPositions: {},
  requestPins: [],
  loading: false,
  error: null,

  fetchFleet: async () => {
    set({ loading: true, error: null });
    try {
      const response = await apiClient.get('/ambulances');
      set({
        ambulances: response.data.data.ambulances || [],
        loading: false,
      });
    } catch (error: any) {
      set({
        error: error.message || 'Failed to fetch fleet',
        loading: false,
      });
    }
  },

  fetchDrivers: async () => {
    set({ loading: true, error: null });
    try {
      const response = await apiClient.get('/users', {
        params: { role: 'driver' },
      });
      set({
        drivers: response.data.data.users || [],
        loading: false,
      });
    } catch (error: any) {
      set({
        error: error.message || 'Failed to fetch drivers',
        loading: false,
      });
    }
  },

  fetchFleetLocations: async () => {
    try {
      const response = await apiClient.get('/location/fleet');
      const locations: Array<any> = response.data.data || [];
      const positions: Record<number, AmbulancePosition> = {};
      locations.forEach((loc) => {
        positions[Number(loc.ambulanceId)] = {
          lat: loc.lat,
          lng: loc.lng,
          heading: loc.heading,
          speed: loc.speedKmh ?? loc.speed_kmh,
          ts: loc.ts,
          incident: !!loc.incident,
          incidentSeverity: loc.incidentSeverity,
        };
      });
      // AUTHORITATIVE replace (not merge): /location/fleet is the source of truth for
      // which units are currently live/deployed (backend already excludes undeployed
      // units and scopes by tenant). Replacing prunes any unit that was undeployed —
      // otherwise a stale marker would linger forever — and prevents cross-tenant
      // leakage when a super-admin switches the watched tenant.
      set({ livePositions: positions });
    } catch { /* periodic re-pull; ignore transient errors */ }
  },

  fetchRequestPins: async () => {
    try {
      const response = await apiClient.get('/requests/map-pins');
      set({ requestPins: response.data?.data ?? [] });
    } catch { /* periodic re-pull; ignore transient errors */ }
  },

  updatePosition: (ambulanceId: number, position: AmbulancePosition) => {
    set((state) => ({
      livePositions: { ...state.livePositions, [ambulanceId]: position },
    }));
  },

  // Drop a unit's live position so its map marker disappears immediately (used when
  // a driver undeploys → ambulance goes offline).
  removePosition: (ambulanceId: number) => {
    set((state) => {
      if (!(ambulanceId in state.livePositions)) return state;
      const next = { ...state.livePositions };
      delete next[ambulanceId];
      return { livePositions: next };
    });
  },

  updateClientPosition: (clientId: number, position: ClientPosition) => {
    set((state) => ({
      clientPositions: { ...state.clientPositions, [clientId]: position },
    }));
  },

  updateAmbulanceStatus: (ambulanceId: number, status: string) => {
    set((state) => ({
      ambulances: state.ambulances.map((a) =>
        a.id === ambulanceId ? {...a, status} : a
      ),
    }));
  },

  addAmbulance: async (ambulance: Partial<Ambulance> & { plateNumber: string }) => {
    try {
      const body: any = {
        plate_number: ambulance.plateNumber,
        model: ambulance.model,
        year: (ambulance as any).year,
        capacity: (ambulance as any).capacity,
      };
      if ((ambulance as any).tenantId) body.tenant_id = (ambulance as any).tenantId;
      const response = await apiClient.post('/ambulances', body);
      const created = response.data.data;
      set((state) => ({
        ambulances: [...state.ambulances, { ...ambulance, id: created.id, status: 'offline', isActive: true } as Ambulance],
      }));
    } catch (error: any) {
      throw new Error(error.message || 'Failed to add ambulance');
    }
  },

  updateAmbulance: async (id: number, data: Partial<Ambulance>) => {
    try {
      const response = await apiClient.patch(`/ambulances/${id}`, data);
      set((state) => ({
        ambulances: state.ambulances.map((amb) =>
          amb.id === id ? response.data.data.ambulance : amb
        ),
      }));
    } catch (error: any) {
      throw new Error(error.message || 'Failed to update ambulance');
    }
  },

  deleteAmbulance: async (id: number) => {
    try {
      await apiClient.delete(`/ambulances/${id}`);
      set((state) => ({
        ambulances: state.ambulances.filter((amb) => amb.id !== id),
      }));
    } catch (error: any) {
      throw new Error(error.message || 'Failed to delete ambulance');
    }
  },
}));
