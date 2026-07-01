import { useState, useEffect, useRef } from 'react';
import { Platform, PermissionsAndroid, AppState, AppStateStatus } from 'react-native';

interface UsePermissionsReturn {
  hasLocationPermission: boolean;
  hasFineLocation: boolean;
  hasBackgroundLocation: boolean;
  requestLocationPermission: () => Promise<boolean>;
  requestBackgroundPermission: () => Promise<boolean>;
}

const usePermissions = (): UsePermissionsReturn => {
  const [hasLocationPermission, setHasLocationPermission] = useState(false);
  const [hasFineLocation, setHasFineLocation] = useState(false);
  const [hasBackgroundLocation, setHasBackgroundLocation] = useState(false);
  const appState = useRef<AppStateStatus>(AppState.currentState);

  const checkPermissions = async () => {
    if (Platform.OS === 'android') {
      const fineLocation = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
      );
      const backgroundLocation = await PermissionsAndroid.check(
        PermissionsAndroid.PERMISSIONS.ACCESS_BACKGROUND_LOCATION
      );

      setHasFineLocation(fineLocation);
      setHasBackgroundLocation(backgroundLocation);
      setHasLocationPermission(fineLocation);
    } else {
      // iOS — assume granted (react-native-geolocation-service handles iOS internally)
      setHasLocationPermission(true);
      setHasFineLocation(true);
    }
  };

  const requestLocationPermission = async (): Promise<boolean> => {
    if (Platform.OS === 'android') {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
        {
          title: 'Location Permission Required',
          message: 'AMBULINK needs your location to dispatch ambulances to you and track routes.',
          buttonNeutral: 'Ask Later',
          buttonNegative: 'Deny',
          buttonPositive: 'Allow',
        }
      );

      const hasPermission = granted === PermissionsAndroid.RESULTS.GRANTED;
      setHasFineLocation(hasPermission);
      setHasLocationPermission(hasPermission);
      return hasPermission;
    }
    return true;
  };

  const requestBackgroundPermission = async (): Promise<boolean> => {
    if (Platform.OS === 'android' && Platform.Version >= 29) {
      const granted = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.ACCESS_BACKGROUND_LOCATION
      );

      const hasPermission = granted === PermissionsAndroid.RESULTS.GRANTED;
      setHasBackgroundLocation(hasPermission);
      return hasPermission;
    }
    return true;
  };

  useEffect(() => {
    checkPermissions();

    // Re-check every time the app returns to foreground so that if the user
    // just granted location in the system dialog (or Settings), the state
    // updates immediately without requiring a manual "Retry" tap.
    const sub = AppState.addEventListener('change', (nextState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextState === 'active') {
        checkPermissions();
      }
      appState.current = nextState;
    });

    return () => sub.remove();
  }, []);

  return {
    hasLocationPermission,
    hasFineLocation,
    hasBackgroundLocation,
    requestLocationPermission,
    requestBackgroundPermission,
  };
};

export default usePermissions;
