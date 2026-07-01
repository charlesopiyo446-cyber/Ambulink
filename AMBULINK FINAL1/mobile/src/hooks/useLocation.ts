import { useState, useEffect } from 'react';
import gpsService, { LocationData } from '../services/gpsService';
import usePermissions from './usePermissions';

interface UseLocationReturn {
  location: LocationData | null;
  error: string | null;
  loading: boolean;
  requestLocation: () => Promise<void>;
}

const useLocation = (): UseLocationReturn => {
  const [location, setLocation] = useState<LocationData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const { hasLocationPermission, requestLocationPermission } = usePermissions();

  const requestLocation = async () => {
    setLoading(true);
    setError(null);

    try {
      if (!hasLocationPermission) {
        const granted = await requestLocationPermission();
        if (!granted) {
          throw new Error('Location permission denied. Please enable location in Settings.');
        }
      }

      const currentLocation = await gpsService.getCurrentPosition();
      setLocation(currentLocation);
      setError(null);
    } catch (err: any) {
      console.error('Location error:', err);
      // code 3 = TIMEOUT, code 2 = POSITION_UNAVAILABLE
      const msg =
        err.code === 3
          ? 'Location timed out. Ensure GPS is on and you have a clear sky view.'
          : err.code === 2
          ? 'Location unavailable. Check that GPS is enabled on your device.'
          : err.message || 'Failed to get location.';
      setError(msg);
      // Keep any previously acquired location rather than clearing it
    } finally {
      setLoading(false);
    }
  };

  // Get initial location on mount
  useEffect(() => {
    if (hasLocationPermission) {
      requestLocation();
    }
  }, [hasLocationPermission]);

  return {
    location,
    error,
    loading,
    requestLocation,
  };
};

export default useLocation;
