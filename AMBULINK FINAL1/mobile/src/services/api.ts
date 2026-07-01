import axios, { AxiosInstance, AxiosError, InternalAxiosRequestConfig } from 'axios';
import {
  getApiBaseUrl,
  initServerUrl,
  startNetworkListener,
  startConnectivityMonitor,
  onServerUrlChange,
  recoverConnection,
} from '../config/serverConfig';
import { getTokens, saveTokens, deleteTokens } from '../utils/storage';
import { store } from '../redux/store';
import { logoutThunk } from '../redux/slices/authSlice';

let isRefreshing = false;
let failedQueue: Array<{ resolve: (token: string) => void; reject: (err: any) => void }> = [];

const processQueue = (error: any, token: string | null = null) => {
  failedQueue.forEach(p => (error ? p.reject(error) : p.resolve(token!)));
  failedQueue = [];
};

const apiClient: AxiosInstance = axios.create({
  baseURL:  getApiBaseUrl(), // sync initial value; updated once probe completes
  timeout:  30_000,
  headers:  {
    'Content-Type': 'application/json',
    // When the backend is reached over an ngrok free tunnel, ngrok otherwise
    // serves an HTML "you are about to visit" interstitial instead of the API
    // JSON. This header tells ngrok to skip it. Harmless on direct LAN/USB.
    'ngrok-skip-browser-warning': 'true',
  },
});

// ── Server URL initialisation ─────────────────────────────────────────────────

// Probe for a working server URL on startup and update baseURL
initServerUrl()
  .then(url => { apiClient.defaults.baseURL = `${url}/api/v1`; })
  .catch(() => {});

// Subscribe to ALL future URL changes (fired by network listener AND USB monitor).
// This keeps axios in sync without polling.
onServerUrlChange(url => {
  apiClient.defaults.baseURL = `${url}/api/v1`;
});

// Watch for network type/IP changes (WiFi ↔ USB ↔ cellular, DHCP renewal, etc.)
startNetworkListener();

// Continuously (every 5 s) confirm the backend is reachable and auto-recover:
//   • switches to USB/localhost when a cable is plugged in (adb reverse)
//   • re-scans the WiFi subnet and switches when the server moves or comes back
//   • keeps searching until connected if the backend was stopped and restarted
startConnectivityMonitor();

// ── Called from ServerSettingsScreen after the user manually saves a URL ──────
export const refreshApiBaseUrl = (serverUrl: string) => {
  apiClient.defaults.baseURL = `${serverUrl}/api/v1`;
};

// ── Request interceptor — attach JWT ─────────────────────────────────────────
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const tokens = await getTokens();
    if (tokens?.accessToken) {
      config.headers.Authorization = `Bearer ${tokens.accessToken}`;
    }
    // Super-admin tenant context: scope every request to the selected tenant so the
    // SA sees and manages exactly that tenant's data (backend auth.js reads it).
    try {
      const actingTenantId = store?.getState()?.auth?.actingTenantId;
      if (actingTenantId) {
        config.headers['X-Act-As-Tenant'] = String(actingTenantId);
      }
    } catch {
      /* store not ready — ignore */
    }
    return config;
  },
  error => Promise.reject(error),
);

// Debounce on-demand recovery so a burst of failed requests triggers a single
// re-detection (e.g. the moment the USB cable is pulled, many calls fail at once).
let _lastRecover = 0;
const triggerRecover = () => {
  const now = Date.now();
  if (now - _lastRecover > 1500) { _lastRecover = now; recoverConnection().catch(() => {}); }
};

// ── Response interceptor — silent token refresh on 401 ───────────────────────
apiClient.interceptors.response.use(
  response => response,
  async (error: AxiosError) => {
    const originalRequest: any = error.config;

    // No HTTP response = network/transport failure (server unreachable, USB
    // unplugged, WiFi dropped). Re-detect the server immediately so the app
    // switches transport (USB → WiFi) without waiting for the 5 s monitor tick.
    if (!error.response) triggerRecover();

    // Auth endpoints (login, register, refresh, verify-otp, password reset)
    // legitimately return 401 when credentials are wrong or the account is
    // locked. Do NOT attempt a token refresh for these — let the real backend
    // message ("Invalid credentials", "Account locked…") propagate unchanged.
    const reqUrl: string = originalRequest?.url || '';
    const isAuthEndpoint = /\/auth\/(login|register|refresh|verify-otp|forgot-password|reset-password|logout)/.test(reqUrl);

    if (error.response?.status === 401 && !originalRequest._retry && !isAuthEndpoint) {
      if (isRefreshing) {
        return new Promise<string>((resolve, reject) => {
          failedQueue.push({ resolve, reject });
        })
          .then(token => {
            originalRequest.headers.Authorization = `Bearer ${token}`;
            return apiClient(originalRequest);
          })
          .catch(err => Promise.reject(err));
      }

      originalRequest._retry = true;
      isRefreshing = true;

      try {
        const tokens = await getTokens();
        // No stored session to refresh — surface the ORIGINAL 401 (e.g. the
        // backend's actual message) rather than a misleading "No refresh token".
        if (!tokens?.refreshToken) {
          isRefreshing = false;
          return Promise.reject(error);
        }

        const currentBase = apiClient.defaults.baseURL || getApiBaseUrl();
        const response = await axios.post(
          `${currentBase}/auth/refresh`,
          { refreshToken: tokens.refreshToken },
          { timeout: 15_000 },
        );

        const { accessToken, refreshToken: newRefresh } = response.data.data;
        await saveTokens(accessToken, newRefresh ?? tokens.refreshToken);

        processQueue(null, accessToken);
        originalRequest.headers.Authorization = `Bearer ${accessToken}`;
        return apiClient(originalRequest);
      } catch (refreshError) {
        processQueue(refreshError, null);
        await deleteTokens();
        if (store) store.dispatch(logoutThunk());
        return Promise.reject(refreshError);
      } finally {
        isRefreshing = false;
      }
    }

    return Promise.reject(error);
  },
);

export default apiClient;
