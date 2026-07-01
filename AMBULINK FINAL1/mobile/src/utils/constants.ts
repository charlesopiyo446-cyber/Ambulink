import Config from 'react-native-config';

export const API_BASE_URL = Config.API_BASE_URL ?? 'http://10.0.2.2:3000/api/v1';
export const WS_URL = Config.WS_URL ?? 'ws://10.0.2.2:3000';
export const GOOGLE_MAPS_API_KEY = Config.GOOGLE_MAPS_API_KEY ?? '';

export const COLORS = {
  primary: '#E63946',
  secondary: '#457B9D',
  emergency: '#DC2626',
  success: '#10B981',
  warning: '#F59E0B',
  danger: '#EF4444',
  available: '#10B981',
  enRoute: '#F59E0B',
  transporting: '#3B82F6',
  offline: '#6B7280',
  pending: '#F59E0B',
  completed: '#10B981',
  cancelled: '#6B7280',
  background: '#F9FAFB',
  white: '#FFFFFF',
  text: '#111827',
  textSecondary: '#6B7280',
  border: '#E5E7EB',
};

export const FONTS = {
  regular: 'System',
  medium: 'System',
  bold: 'System',
  // Font size shorthands
  h1: 28,
  h2: 22,
  h3: 18,
  body: 15,
  small: 13,
};

export const SIZES = {
  padding: 16,
  borderRadius: 8,
  iconSize: 24,
};

// Per spec Section 4.5: GPS ping frequency by ambulance operational state
export const GPS_INTERVALS = {
  EN_ROUTE:     5000,  // 5 s  — driving to scene; high-frequency for client ETA accuracy
  AVAILABLE:   15000,  // 15 s — deployed, awaiting dispatch; fleet awareness
  DEPLOYMENT:  15000,  // 15 s — alias for AVAILABLE used at self-deploy time
  ON_SCENE:    15000,  // 15 s — at client location; ambulance stationary
  TRANSPORTING: 5000,  // 5 s  — patient on board; hospital needs live position
  COMPLETED:   30000,  // 30 s — trip done, between assignments; reduced frequency
  CLIENT_ACTIVE: 30000, // 30 s while a client request is active
  CLIENT_IDLE: 60000,  // 60 s when client is idle but logged in
  IDLE: 60000,
};

// Max GPS accuracy (metres) the app will still POST for fleet-map display. The
// backend stores fixes up to this ceiling (GPS_DISPLAY_ACCURACY_MAX_M). A previous
// 150 m gate meant a deployed unit with only a coarse Wi-Fi/cell fix (common indoors
// or while GPS warms up) posted NOTHING, so it showed as deployed on the dashboard
// but never got a pin on the realtime fleet map. Posting an approximate position is
// far better than hiding the unit; dispatch stays accurate via server-side staleness.
export const GPS_DISPLAY_ACCURACY_MAX_M = 2000;

// Client session dormancy — app stops GPS after this many ms of no user activity
export const CLIENT_DORMANCY_MS = 600000; // 10 minutes

export const REQUEST_STATUS = {
  PENDING: 'pending',
  PENDING_NO_UNITS: 'pending_no_units',
  PARTIALLY_ACCEPTED: 'partially_accepted', // multi-unit: some but not all slots filled
  ACCEPTED: 'accepted',
  IN_PROGRESS: 'in_progress',
  TRANSPORTING: 'transporting',
  COMPLETED: 'completed',
  CANCELLED: 'cancelled',
  CANCELLED_ADMIN: 'cancelled_admin',
  FAILED: 'failed',
};

export const AMBULANCE_STATUS = {
  AVAILABLE: 'available',
  EN_ROUTE: 'en_route',
  TRANSPORTING: 'transporting',
  MAINTENANCE: 'maintenance',
  OFFLINE: 'offline',
};

export const EMERGENCY_TYPES = {
  ACCIDENT: 'accident',
  CARDIAC: 'cardiac',
  OBSTETRIC: 'obstetric',
  TRAUMA: 'trauma',
  GENERAL: 'general',
  OTHER: 'other',
};
