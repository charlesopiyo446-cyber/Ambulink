import { NativeModules, NativeEventEmitter, Platform, EmitterSubscription } from 'react-native';
import Geolocation from 'react-native-geolocation-service';

const { ForegroundServiceModule, GPSModule } = NativeModules;

export interface LocationData {
  lat: number;
  lng: number;
  accuracy: number;
  heading: number;
  speed: number;
  timestamp: number;
}

class GPSService {
  private eventEmitter: NativeEventEmitter | null = null;
  private listeners: Map<string, EmitterSubscription> = new Map();

  constructor() {
    if (Platform.OS === 'android' && GPSModule) {
      this.eventEmitter = new NativeEventEmitter(GPSModule);
    }
  }

  /**
   * Start foreground service for background GPS tracking
   * @param intervalMs - GPS update interval in milliseconds
   * @param mode - 'deployment' (5 min idle), 'trip' (5 s active), 'client'
   */
  async startTracking(intervalMs: number = 5000, mode: string = 'deployment'): Promise<void> {
    if (Platform.OS === 'android' && ForegroundServiceModule) {
      try {
        await ForegroundServiceModule.startService(intervalMs, mode);
        console.log(`GPS tracking started: ${mode} @ ${intervalMs}ms`);
      } catch (error) {
        console.error('Failed to start GPS tracking:', error);
        throw error;
      }
    }
  }

  /**
   * Stop foreground service
   */
  async stopTracking(): Promise<void> {
    if (Platform.OS === 'android' && ForegroundServiceModule) {
      try {
        await ForegroundServiceModule.stopService();
        console.log('GPS tracking stopped');
      } catch (error) {
        console.error('Failed to stop GPS tracking:', error);
        throw error;
      }
    }
  }

  /**
   * Check if foreground service is running
   */
  async isTracking(): Promise<boolean> {
    if (Platform.OS === 'android' && ForegroundServiceModule) {
      try {
        return await ForegroundServiceModule.isRunning();
      } catch (error) {
        console.error('Failed to check tracking status:', error);
        return false;
      }
    }
    return false;
  }

  /**
   * Get current GPS position (one-shot) with low-accuracy fallback.
   * High-accuracy attempt first (20 s); on failure falls back to network/cell
   * location (15 s, accepts up to 5-min cached fix) so indoor/emulator use
   * still gets a usable coordinate rather than a hard timeout.
   */
  async getCurrentPosition(): Promise<LocationData> {
    const toLocationData = (position: any): LocationData => ({
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: position.coords.accuracy,
      heading: position.coords.heading || 0,
      speed: position.coords.speed || 0,
      timestamp: position.timestamp,
    });

    return new Promise((resolve, reject) => {
      Geolocation.getCurrentPosition(
        (position) => resolve(toLocationData(position)),
        () => {
          // Fallback: network/cell location — acceptable for dispatch pre-fill
          Geolocation.getCurrentPosition(
            (position) => resolve(toLocationData(position)),
            (err) => reject(err),
            { enableHighAccuracy: false, timeout: 15000, maximumAge: 300000 }
          );
        },
        { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 }
      );
    });
  }

  /**
   * Watch position updates (continuous)
   * @param callback - Called on each location update
   */
  watchPosition(callback: (location: LocationData) => void): number {
    const watchId = Geolocation.watchPosition(
      (position) => {
        const locationData: LocationData = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: position.coords.accuracy,
          heading: position.coords.heading || 0,
          speed: position.coords.speed || 0,
          timestamp: position.timestamp,
        };

        // Discard only implausible speed (>180 km/h ≈ 50 m/s); keep coarse fixes so a
        // deployed unit still surfaces on the map (approximate position beats none).
        if (locationData.speed < 50) {
          callback(locationData);
        }
      },
      (error) => {
        console.error('GPS watch error:', error);
      },
      {
        enableHighAccuracy: true,
        distanceFilter: 10, // Update every 10 meters
        interval: 5000,
        fastestInterval: 3000,
      }
    );

    return watchId;
  }

  /**
   * Clear position watch
   */
  clearWatch(watchId: number): void {
    Geolocation.clearWatch(watchId);
  }

  /**
   * Listen to location updates from the foreground service.
   * @param id  Stable key for this listener (e.g. 'navigation', 'deployment').
   *            Calling addLocationListener with the same id replaces the previous subscription.
   */
  addLocationListener(id: string, callback: (location: LocationData) => void): void {
    if (!this.eventEmitter) return;
    // Remove any previous subscription under this id first
    const existing = this.listeners.get(id);
    if (existing) {
      existing.remove();
      this.listeners.delete(id);
    }
    const sub = this.eventEmitter.addListener('LocationUpdate', callback);
    this.listeners.set(id, sub);
  }

  /**
   * Remove a named location listener added with addLocationListener(id, ...).
   */
  removeLocationListener(id: string): void {
    const sub = this.listeners.get(id);
    if (sub) {
      sub.remove();
      this.listeners.delete(id);
    }
  }

  /** Remove all active location listeners. */
  removeAllLocationListeners(): void {
    this.listeners.forEach(sub => sub.remove());
    this.listeners.clear();
  }
}

export default new GPSService();
