/**
 * AMBULINK Web Dashboard Formatters
 */

import { format, formatDistanceToNow, parseISO } from 'date-fns';

/**
 * Format date to locale-aware display
 */
export const formatDate = (iso: string, formatStr: string = 'PPpp'): string => {
  try {
    return format(parseISO(iso), formatStr);
  } catch {
    return iso;
  }
};

/**
 * Format date to relative time (e.g., "2 hours ago")
 */
export const formatRelativeTime = (iso: string): string => {
  try {
    return formatDistanceToNow(parseISO(iso), { addSuffix: true });
  } catch {
    return iso;
  }
};

/**
 * Format currency in UGX
 */
export const formatCurrency = (ugx: number): string => {
  return `UGX ${ugx.toLocaleString('en-UG')}`;
};

/**
 * Format duration in seconds to human-readable format
 */
export const formatDuration = (seconds: number): string => {
  if (seconds < 60) {
    return `${seconds} sec`;
  }
  
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) {
    return `${minutes} min`;
  }
  
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  return remainingMinutes > 0 
    ? `${hours} hr ${remainingMinutes} min`
    : `${hours} hr`;
};

/**
 * Format distance in kilometers
 */
export const formatDistance = (km: number): string => {
  if (km < 1) {
    return `${Math.round(km * 1000)} m`;
  }
  return `${km.toFixed(1)} km`;
};

/**
 * Format phone number
 */
export const formatPhone = (phone: string): string => {
  // Format +256771234567 to +256 77 123 4567
  if (phone.startsWith('+256')) {
    return phone.replace(/(\+256)(\d{2})(\d{3})(\d{4})/, '$1 $2 $3 $4');
  }
  return phone;
};

/**
 * Format percentage
 */
export const formatPercentage = (value: number, decimals: number = 1): string => {
  return `${value.toFixed(decimals)}%`;
};

/**
 * Truncate text with ellipsis
 */
export const truncateText = (text: string, maxLength: number): string => {
  if (text.length <= maxLength) return text;
  return `${text.substring(0, maxLength)}...`;
};

/**
 * Format coordinates
 */
export const formatCoordinates = (lat: number, lng: number): string => {
  return `${lat.toFixed(6)}, ${lng.toFixed(6)}`;
};
