/**
 * AMBULINK Request Store
 * Request management state
 */

import { create } from 'zustand';
import apiClient from '@/services/apiClient';

interface Request {
  id: number;
  clientId: number;
  requestType: string;
  emergencyType?: string;
  status: string;
  sceneLat: number;
  sceneLng: number;
  sceneAddress?: string;
  ambulancesNeeded: number;
  createdAt: string;
  updatedAt: string;
}

interface RequestFilters {
  status?: string;
  type?: string;
  startDate?: string;
  endDate?: string;
}

interface Pagination {
  page: number;
  limit: number;
  total: number;
  pages: number;
}

interface RequestState {
  requests: Request[];
  selectedRequest: Request | null;
  filters: RequestFilters;
  pagination: Pagination;
  loading: boolean;
  error: string | null;
  
  // Actions
  fetchRequests: (filters?: RequestFilters) => Promise<void>;
  fetchRequestById: (id: number) => Promise<void>;
  acceptRequest: (id: number, data: any) => Promise<void>;
  declineRequest: (id: number, reason: string) => Promise<void>;
  addRequest: (request: Request) => void;
  updateRequest: (request: Request) => void;
  setFilters: (filters: RequestFilters) => void;
  setPage: (page: number) => void;
}

export const useRequestStore = create<RequestState>((set, get) => ({
  requests: [],
  selectedRequest: null,
  filters: {},
  pagination: {
    page: 1,
    limit: 20,
    total: 0,
    pages: 0,
  },
  loading: false,
  error: null,

  fetchRequests: async (filters?: RequestFilters) => {
    set({ loading: true, error: null });
    try {
      const currentFilters = filters || get().filters;
      const { page, limit } = get().pagination;

      const response = await apiClient.get('/requests', {
        params: {
          ...currentFilters,
          page,
          limit,
        },
      });

      const { requests, total, pages } = response.data.data;

      set({
        requests,
        pagination: { page, limit, total, pages },
        filters: currentFilters,
        loading: false,
      });
    } catch (error: any) {
      set({
        error: error.message || 'Failed to fetch requests',
        loading: false,
      });
    }
  },

  fetchRequestById: async (id: number) => {
    set({ loading: true, error: null });
    try {
      const response = await apiClient.get(`/requests/${id}`);
      set({
        selectedRequest: response.data.data,
        loading: false,
      });
    } catch (error: any) {
      set({
        error: error.message || 'Failed to fetch request',
        loading: false,
      });
    }
  },

  acceptRequest: async (id: number, data: any) => {
    try {
      await apiClient.patch(`/requests/${id}/accept`, data);
      // Refresh requests
      await get().fetchRequests();
    } catch (error: any) {
      throw new Error(error.message || 'Failed to accept request');
    }
  },

  declineRequest: async (id: number, reason: string) => {
    try {
      await apiClient.patch(`/requests/${id}/decline`, { reason });
      // Refresh requests
      await get().fetchRequests();
    } catch (error: any) {
      throw new Error(error.message || 'Failed to decline request');
    }
  },

  addRequest: (_request: any) => {
    // WebSocket only sends { requestId, status } — re-fetch to get full data
    get().fetchRequests();
  },

  updateRequest: (partial: any) => {
    // WebSocket sends { requestId, status } — do a partial status update
    const id = partial.id ?? partial.requestId;
    if (!id) return;
    set((state): Partial<RequestState> => ({
      requests: state.requests.map((req) =>
        req.id === id ? { ...req, status: (partial.status ?? req.status) as string } : req
      ),
      selectedRequest:
        state.selectedRequest && state.selectedRequest.id === id
          ? { ...state.selectedRequest, status: (partial.status ?? state.selectedRequest.status) as string }
          : state.selectedRequest,
    }));
  },

  setFilters: (filters: RequestFilters) => {
    set({ filters, pagination: { ...get().pagination, page: 1 } });
  },

  setPage: (page: number) => {
    set((state) => ({
      pagination: { ...state.pagination, page },
    }));
  },
}));
