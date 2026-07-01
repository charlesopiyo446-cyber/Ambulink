/**
 * AMBULINK API Client
 * Axios instance with authentication and error handling
 */

import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import { API_BASE_URL } from '@/utils/constants';
import { useAuthStore } from '@/stores/authStore';

// Create axios instance
const apiClient: AxiosInstance = axios.create({
  baseURL: API_BASE_URL,
  timeout: 30000,
  headers: {
    'Content-Type': 'application/json',
    // When the web app is served over an ngrok free tunnel, ngrok would otherwise
    // return its HTML "abuse interstitial" instead of the JSON API response. This
    // header tells ngrok to skip it. Harmless on localhost / LAN / real hosting.
    'ngrok-skip-browser-warning': 'true',
  },
});

// Request interceptor - inject auth token
apiClient.interceptors.request.use(
  (config: InternalAxiosRequestConfig) => {
    const { token, actingTenantId } = useAuthStore.getState();
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    // Super-admin tenant context: scope every request to the selected tenant so
    // the SA sees and manages exactly that tenant's data (backend auth.js reads it).
    if (actingTenantId && config.headers) {
      config.headers['X-Act-As-Tenant'] = String(actingTenantId);
    }
    return config;
  },
  (error: AxiosError) => {
    return Promise.reject(error);
  }
);

const toCamel = (s: string) => s.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

const convertKeys = (obj: any): any => {
  if (Array.isArray(obj)) return obj.map(convertKeys);
  if (obj !== null && typeof obj === 'object') {
    return Object.fromEntries(
      Object.entries(obj).map(([k, v]) => [toCamel(k), convertKeys(v)])
    );
  }
  return obj;
};

// Response interceptor - handle errors
apiClient.interceptors.response.use(
  (response) => {
    if (response.data && typeof response.data === 'object') {
      response.data = convertKeys(response.data);
    }
    return response;
  },
  (error: AxiosError) => {
    const isAuthEndpoint = error.config?.url?.startsWith('/auth/');

    if (error.response?.status === 401 && !isAuthEndpoint) {
      // Unauthorized on a protected route - clear session and redirect
      useAuthStore.getState().logout();
      window.location.href = '/login';
    }

    // Extract error message from backend error shape: { error: { message } }
    const data = error.response?.data as any;
    const errorMessage =
      data?.error?.message ||
      data?.message ||
      (!error.response ? 'Unable to reach server. Please check your connection.' : error.message) ||
      'An unexpected error occurred';

    // Preserve the original response + backend error code on the thrown Error so
    // pages that read `e.response?.data?.error?.message` or `e.code` still get the
    // REAL reason (previously a bare Error masked every failure as a generic
    // "X failed" toast, making real causes — e.g. "Ambulance already deployed" —
    // invisible to the operator).
    const wrapped = new Error(errorMessage) as Error & { response?: unknown; code?: string };
    wrapped.response = error.response;
    wrapped.code = data?.error?.code;
    return Promise.reject(wrapped);
  }
);

export default apiClient;
