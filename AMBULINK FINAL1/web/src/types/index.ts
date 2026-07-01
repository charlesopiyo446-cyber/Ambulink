/**
 * AMBULINK Web Dashboard Types
 */

export interface User {
  id: number;
  role: string;
  fullName: string;
  phone: string;
  tenantId?: number;
  isActive: boolean;
  isVerified: boolean;
}

export interface Request {
  id: number;
  clientId: number;
  requestType: 'emergency' | 'non_emergency';
  emergencyType?: 'accident' | 'cardiac' | 'obstetric' | 'trauma' | 'general' | 'other';
  status: 'pending' | 'pending_no_units' | 'accepted' | 'in_progress' | 'transporting' | 'completed' | 'cancelled' | 'cancelled_admin' | 'failed';
  sceneLat: number;
  sceneLng: number;
  sceneAddress?: string;
  sceneAccuracyM?: number;
  ambulancesNeeded: number;
  slotsAssigned: number;
  slotsFilled: number;
  responseTimeS?: number;
  createdAt: string;
  updatedAt: string;
  acceptedAt?: string;
  completedAt?: string;
}

export interface Ambulance {
  id: number;
  tenantId: number;
  plateNumber: string;
  model?: string;
  year?: number;
  capacity: number;
  status: 'available' | 'en_route' | 'transporting' | 'maintenance' | 'offline';
  currentDriverId?: number;
  isActive: boolean;
  lastServiceDate?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Driver {
  id: number;
  tenantId: number;
  fullName: string;
  phone: string;
  ambulanceId?: number;
  isActive: boolean;
  isVerified: boolean;
  createdAt: string;
}

export interface Assignment {
  id: number;
  requestId: number;
  ambulanceId: number;
  driverId: number;
  tenantId: number;
  status: 'notified' | 'accepted' | 'declined' | 'en_route' | 'on_scene' | 'transporting' | 'completed' | 'cancelled';
  haversineDistKm?: number;
  roadDistKm?: number;
  roadDurationS?: number;
  notifiedAt: string;
  acceptedAt?: string;
  declinedAt?: string;
  completedAt?: string;
  actualDurationS?: number;
}

export interface Tenant {
  id: number;
  name: string;
  type: 'hospital' | 'independent' | 'government';
  district: string;
  region: string;
  coverageRadiusKm?: number;
  contactPhone: string;
  contactEmail?: string;
  isActive: boolean;
  createdAt: string;
}

export interface DashboardMetrics {
  pendingRequests: number;
  activeTrips: number;
  availableAmbulances: number;
  slaPercentageToday: number;
  avgResponseTime: number;
  totalRequestsToday: number;
}

export interface FleetStatus {
  available: number;
  en_route: number;
  transporting: number;
  maintenance: number;
  offline: number;
}

export interface AmbulancePosition {
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  timestamp: string;
}

export interface Report {
  id: number;
  type: string;
  generatedBy: number;
  startDate: string;
  endDate: string;
  data: any;
  createdAt: string;
}

export interface SLAViolation {
  id: number;
  requestId: number;
  violationType: string;
  severity: 'low' | 'medium' | 'high' | 'critical';
  responseTimeS: number;
  createdAt: string;
}
