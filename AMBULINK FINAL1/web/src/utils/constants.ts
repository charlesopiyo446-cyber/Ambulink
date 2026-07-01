/**
 * AMBULINK Web Dashboard Constants
 */

// API calls go through the Vite dev-server proxy (/api/* → backend).
// Any device on the same WiFi can browse to http://<PC-IP>:5173 and all
// API calls are transparently forwarded by the Vite proxy running on the PC.
// In production set VITE_API_URL to the public backend URL.
export const API_BASE_URL = import.meta.env.VITE_API_URL || '/api/v1';

// WS_URL — derived from the browser's current origin and routed through the
// Vite dev-server's /ws proxy (which forwards to the backend's root WS path).
// Going through the proxy — rather than hitting :3000 directly — means the
// socket inherits the page's protocol and port, so it works in every context:
//   • HTTP  localhost:5173        → ws://localhost:5173/ws
//   • HTTPS <PC-IP>:5173 (LAN)    → wss://<PC-IP>:5173/ws   (no mixed content)
// A direct wss://<host>:3000 would fail under HTTPS because the backend doesn't
// terminate TLS on 3000; bridging via Vite avoids needing a cert there.
// Never use VITE_BACKEND_URL here — it contains "localhost", which in the
// browser means the CLIENT device, not the server PC.
export const WS_URL: string =
  import.meta.env.VITE_WS_URL ||
  (() => {
    if (typeof window !== 'undefined') {
      const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
      return `${proto}://${window.location.host}/ws`;
    }
    return 'ws://localhost:5173/ws';
  })();
export const GOOGLE_MAPS_API_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

// Max GPS accuracy (metres) the browser will still POST for fleet-map display, kept
// in lockstep with the backend ceiling (GPS_DISPLAY_ACCURACY_MAX_M). A laptop/desktop
// has no GPS chip and reports coarse Wi-Fi/IP accuracy (often 500–5000 m); the old
// 150 m gate dropped EVERY such fix, so a web-deployed driver streamed nothing and the
// unit never appeared on the map. An approximate position beats no position; dispatch
// stays accurate via server-side staleness checks.
export const GPS_DISPLAY_ACCURACY_MAX_M = 2000;

export const ROLES = {
  CLIENT: 'client',
  DISPATCHER: 'dispatcher',
  DRIVER: 'driver',
  HOSPITAL_ADMIN: 'hospital_admin',
  HOSPITAL_SYSADMIN: 'hospital_sysadmin',
  FLEET_MANAGER: 'fleet_manager',
  REPORT_ANALYST: 'report_analyst',
  SUPER_ADMIN: 'super_admin',
} as const;

export const STATUS_COLORS = {
  pending: 'yellow',
  pending_no_units: 'orange',
  partially_accepted: 'orange', // multi-unit: some slots filled, more needed
  accepted: 'blue',
  in_progress: 'blue',
  transporting: 'indigo',
  completed: 'green',
  cancelled: 'red',
  cancelled_admin: 'red',
  failed: 'red',
  declined: 'gray',
  superseded: 'gray',
} as const;

export const AMBULANCE_STATUS_COLORS = {
  available: 'green',
  en_route: 'blue',
  transporting: 'purple',
  maintenance: 'orange',
  offline: 'gray',
} as const;

export const EMERGENCY_TYPES = {
  accident: 'Accident',
  cardiac: 'Cardiac',
  obstetric: 'Obstetric',
  trauma: 'Trauma',
  general: 'General',
  other: 'Other',
} as const;

export const REQUEST_TYPES = {
  emergency: 'Emergency',
  non_emergency: 'Non-Emergency',
} as const;

export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_LIMIT: 20,
  LIMIT_OPTIONS: [10, 20, 50, 100],
} as const;

export const POLLING_INTERVALS = {
  DASHBOARD_METRICS: 30000, // 30 seconds
  LIVE_REQUESTS: 15000, // 15 seconds
  FLEET_STATUS: 10000, // 10 seconds
} as const;
