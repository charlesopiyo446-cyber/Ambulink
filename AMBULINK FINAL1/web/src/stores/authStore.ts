/**
 * AMBULINK Auth Store
 * Authentication state management with Zustand
 */

import { create } from 'zustand';
import apiClient from '@/services/apiClient';

interface User {
  id: number;
  role: string;
  fullName: string;
  phone: string;
  tenantId?: number;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  // Super-admin tenant context: the tenant the SA is currently "acting as".
  // When set, the api client attaches X-Act-As-Tenant so every request scopes to
  // this tenant, and the live map watches this tenant's realtime channel.
  actingTenantId: number | null;
  actingTenantName: string | null;

  // Actions
  login: (phone: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  setUser: (user: User) => void;
  setToken: (token: string) => void;
  clearError: () => void;
  setActingTenant: (id: number, name: string) => void;
  clearActingTenant: () => void;
}

export const useAuthStore = create<AuthState>()((set) => ({
  user: null,
  token: null,
  isAuthenticated: false,
  loading: false,
  error: null,
  actingTenantId: null,
  actingTenantName: null,

  login: async (phone: string, password: string) => {
    set({ loading: true, error: null });
    try {
      const response = await apiClient.post('/auth/login', {
        phone,
        password,
      });

      const { accessToken, user } = response.data.data;

      // Store in localStorage
      localStorage.setItem('ambulink-token', accessToken);
      localStorage.setItem('ambulink-user', JSON.stringify(user));

      set({
        user,
        token: accessToken,
        isAuthenticated: true,
        loading: false,
      });
    } catch (error: any) {
      set({
        error: error.message || 'Login failed',
        loading: false,
      });
      throw error;
    }
  },

  logout: async () => {
    const token = useAuthStore.getState().token;
    try {
      if (token) {
        await apiClient.post('/auth/logout');
      }
    } catch (error) {
      console.error('Logout error:', error);
    } finally {
      localStorage.removeItem('ambulink-token');
      localStorage.removeItem('ambulink-user');
      localStorage.removeItem('ambulink-acting-tenant');
      set({
        user: null,
        token: null,
        isAuthenticated: false,
        error: null,
        actingTenantId: null,
        actingTenantName: null,
      });
    }
  },

  setUser: (user: User) => {
    set({ user });
    localStorage.setItem('ambulink-user', JSON.stringify(user));
  },

  setToken: (token: string) => {
    set({ token, isAuthenticated: true });
    localStorage.setItem('ambulink-token', token);
  },

  clearError: () => {
    set({ error: null });
  },

  setActingTenant: (id: number, name: string) => {
    localStorage.setItem('ambulink-acting-tenant', JSON.stringify({ id, name }));
    set({ actingTenantId: id, actingTenantName: name });
  },

  clearActingTenant: () => {
    localStorage.removeItem('ambulink-acting-tenant');
    set({ actingTenantId: null, actingTenantName: null });
  },
}));

// Initialize from localStorage on app start
const storedToken = localStorage.getItem('ambulink-token');
const storedUser = localStorage.getItem('ambulink-user');

if (storedToken && storedUser) {
  try {
    const user = JSON.parse(storedUser);
    // Restore a previously-selected super-admin tenant context (if any)
    let actingTenantId: number | null = null;
    let actingTenantName: string | null = null;
    if (user?.role === 'super_admin') {
      try {
        const act = JSON.parse(localStorage.getItem('ambulink-acting-tenant') || 'null');
        if (act && act.id) { actingTenantId = act.id; actingTenantName = act.name ?? null; }
      } catch { /* ignore */ }
    }
    useAuthStore.setState({
      token: storedToken,
      user,
      isAuthenticated: true,
      actingTenantId,
      actingTenantName,
    });
  } catch (error) {
    console.error('Failed to parse stored user:', error);
    localStorage.removeItem('ambulink-token');
    localStorage.removeItem('ambulink-user');
  }
}
