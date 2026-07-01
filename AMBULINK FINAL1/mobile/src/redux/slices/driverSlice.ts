import {createSlice, PayloadAction, createAsyncThunk} from '@reduxjs/toolkit';
import {Platform, PermissionsAndroid} from 'react-native';
import apiClient from '../../services/api';
import gpsService from '../../services/gpsService';
import {GPS_INTERVALS} from '../../utils/constants';
import {saveDeployment, getDeployment, clearDeployment} from '../../utils/storage';

const ensureLocationPermission = async (): Promise<boolean> => {
  if (Platform.OS !== 'android') return true;
  const already = await PermissionsAndroid.check(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
  );
  if (already) return true;
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
    {
      title: 'Location Permission Required',
      message: 'AMBULINK needs your location to track this ambulance during deployment.',
      buttonNeutral: 'Ask Later',
      buttonNegative: 'Deny',
      buttonPositive: 'Allow',
    }
  );
  return result === PermissionsAndroid.RESULTS.GRANTED;
};

export interface ActiveAssignment {
  id: number;
  status: string;
  client_phone?: string;
  scene_address?: string;
  scene_lat: number;
  scene_lng: number;
  emergency_type?: string;
  created_at: string;
  ambulance_id?: number;
}

export interface DeploymentInfo {
  deploymentId: number;
  ambulanceId: number;
  tenantId: number;
  plateNumber?: string;
  model?: string;
  deployedAt: string;
  gpsIntervalMs: number;
}

interface DriverState {
  ambulanceId: number | null;
  isAvailable: boolean;
  isDeployed: boolean;
  deployment: DeploymentInfo | null;
  currentRequestId: number | null;
  activeAssignment: ActiveAssignment | null;
  gpsInterval: number;
  earnings: {today: number; week: number; month: number};
  todayTrips: number;
  loading: boolean;
  deployLoading: boolean;
  error: string | null;
}

const initialState: DriverState = {
  ambulanceId: null,
  isAvailable: false,
  isDeployed: false,
  deployment: null,
  currentRequestId: null,
  activeAssignment: null,
  gpsInterval: GPS_INTERVALS.IDLE,
  earnings: {today: 0, week: 0, month: 0},
  todayTrips: 0,
  loading: false,
  deployLoading: false,
  error: null,
};

// ── Deployment thunks ────────────────────────────────────────────────────────

/** Driver deploys themselves to an ambulance. Starts GPS at 5-minute interval. */
export const deployThunk = createAsyncThunk(
  'driver/deploy',
  async (
    payload: {ambulanceId: number; notes?: string; deviceId?: string; deviceModel?: string; deviceOs?: string},
    {rejectWithValue}
  ) => {
    try {
      // Ensure location permission before starting the foreground GPS service
      const granted = await ensureLocationPermission();
      if (!granted) {
        return rejectWithValue('Location permission is required to deploy. Please allow location access and try again.');
      }

      const res = await apiClient.post('/deployment/deploy/self', payload);
      const deployment: DeploymentInfo = res.data.data;

      // Per spec Section 4.5: available state pings every 15 s (DEPLOYMENT = AVAILABLE = 15 s)
      await gpsService.startTracking(GPS_INTERVALS.DEPLOYMENT, 'deployment');

      // Persist deployment to survive app restarts
      await saveDeployment(deployment);

      return deployment;
    } catch (err: any) {
      await gpsService.stopTracking();
      return rejectWithValue(err.response?.data?.error?.message || 'Deployment failed');
    }
  }
);

/** Driver undeploys themselves. Stops GPS tracking. */
export const undeployThunk = createAsyncThunk(
  'driver/undeploy',
  async (_, {rejectWithValue}) => {
    try {
      await apiClient.post('/deployment/undeploy', {});
      await gpsService.stopTracking();
      await clearDeployment();
    } catch (err: any) {
      return rejectWithValue(err.response?.data?.error?.message || 'Undeploy failed');
    }
  }
);

/** Restore deployment state on app startup (checks backend for active deployment). */
export const restoreDeploymentThunk = createAsyncThunk(
  'driver/restoreDeployment',
  async (_, {rejectWithValue}) => {
    try {
      const res = await apiClient.get('/deployment/my');
      const deployment = res.data.data?.deployment;
      if (deployment) {
        const info: DeploymentInfo = {
          deploymentId: deployment.id,
          ambulanceId: deployment.ambulance_id,
          tenantId: deployment.tenant_id,
          plateNumber: deployment.plate_number,
          model: deployment.model,
          deployedAt: deployment.deployed_at,
          gpsIntervalMs: GPS_INTERVALS.DEPLOYMENT,
        };
        await saveDeployment(info);
        // Resume GPS tracking at deployment interval
        const isAlreadyTracking = await gpsService.isTracking();
        if (!isAlreadyTracking) {
          await gpsService.startTracking(GPS_INTERVALS.DEPLOYMENT, 'deployment');
        }
        return info;
      }
      return null;
    } catch {
      // Non-critical — don't reject; driver can redeploy manually
      return null;
    }
  }
);

/** Switch GPS to fast interval when a trip starts (called from RequestAlertScreen). */
export const startTripGpsThunk = createAsyncThunk(
  'driver/startTripGps',
  async (_, {rejectWithValue}) => {
    try {
      await gpsService.startTracking(GPS_INTERVALS.EN_ROUTE, 'trip');
    } catch (err: any) {
      return rejectWithValue('Failed to start trip GPS');
    }
  }
);

/** Switch GPS back to deployment interval when trip completes. */
export const endTripGpsThunk = createAsyncThunk(
  'driver/endTripGps',
  async (deployment: DeploymentInfo | null, {rejectWithValue}) => {
    try {
      if (deployment) {
        // Return to available interval (15 s) after completing a trip
        await gpsService.startTracking(GPS_INTERVALS.DEPLOYMENT, 'deployment');
      } else {
        await gpsService.stopTracking();
      }
    } catch (err: any) {
      return rejectWithValue('Failed to restore deployment GPS');
    }
  }
);

// Legacy thunk kept for backwards compatibility
export const toggleAvailabilityThunk = createAsyncThunk(
  'driver/toggleAvailability',
  async (_, {getState, rejectWithValue}) => {
    try {
      const state: any = getState();
      const newStatus = !state.driver.isAvailable;
      const ambulanceId = state.driver.ambulanceId ?? state.driver.deployment?.ambulanceId;

      if (!ambulanceId) throw new Error('No ambulance assigned');

      await apiClient.patch(`/ambulances/${ambulanceId}/status`, {
        status: newStatus ? 'available' : 'offline',
      });

      return newStatus;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to update availability');
    }
  }
);

// ── Slice ────────────────────────────────────────────────────────────────────

const driverSlice = createSlice({
  name: 'driver',
  initialState,
  reducers: {
    setAmbulanceId: (state, action: PayloadAction<number>) => {
      state.ambulanceId = action.payload;
    },
    setAvailability: (state, action: PayloadAction<boolean>) => {
      state.isAvailable = action.payload;
    },
    setCurrentRequest: (state, action: PayloadAction<number | null>) => {
      state.currentRequestId = action.payload;
    },
    setActiveAssignment: (state, action: PayloadAction<ActiveAssignment | null>) => {
      state.activeAssignment = action.payload;
      state.currentRequestId = action.payload?.id ?? null;
    },
    setGpsInterval: (state, action: PayloadAction<number>) => {
      state.gpsInterval = action.payload;
    },
    setEarnings: (state, action: PayloadAction<{today: number; week: number; month: number}>) => {
      state.earnings = action.payload;
    },
    setTodayTrips: (state, action: PayloadAction<number>) => {
      state.todayTrips = action.payload;
    },
    clearError: state => {
      state.error = null;
    },
    /** Called when fleet manager deploys driver via FCM push */
    setDeploymentFromPush: (state, action: PayloadAction<DeploymentInfo>) => {
      state.deployment = action.payload;
      state.isDeployed = true;
      state.ambulanceId = action.payload.ambulanceId;
    },
  },
  extraReducers: builder => {
    builder
      // Deploy
      .addCase(deployThunk.pending, state => {
        state.deployLoading = true;
        state.error = null;
      })
      .addCase(deployThunk.fulfilled, (state, action) => {
        state.deployLoading = false;
        state.deployment = action.payload;
        state.isDeployed = true;
        state.isAvailable = true;
        state.ambulanceId = action.payload.ambulanceId;
        state.gpsInterval = GPS_INTERVALS.DEPLOYMENT;
      })
      .addCase(deployThunk.rejected, (state, action) => {
        state.deployLoading = false;
        state.error = action.payload as string;
      })

      // Undeploy
      .addCase(undeployThunk.pending, state => {
        state.deployLoading = true;
      })
      .addCase(undeployThunk.fulfilled, state => {
        state.deployLoading = false;
        state.deployment = null;
        state.isDeployed = false;
        state.isAvailable = false;
        state.ambulanceId = null;
        state.gpsInterval = GPS_INTERVALS.IDLE;
      })
      .addCase(undeployThunk.rejected, (state, action) => {
        state.deployLoading = false;
        state.error = action.payload as string;
      })

      // Restore deployment on startup
      .addCase(restoreDeploymentThunk.fulfilled, (state, action) => {
        if (action.payload) {
          state.deployment = action.payload;
          state.isDeployed = true;
          state.isAvailable = true;
          state.ambulanceId = action.payload.ambulanceId;
          state.gpsInterval = GPS_INTERVALS.DEPLOYMENT;
        }
      })

      // Trip GPS modes
      .addCase(startTripGpsThunk.fulfilled, state => {
        state.gpsInterval = GPS_INTERVALS.EN_ROUTE;
      })
      .addCase(endTripGpsThunk.fulfilled, (state, action) => {
        state.gpsInterval = action.meta.arg ? GPS_INTERVALS.DEPLOYMENT : GPS_INTERVALS.IDLE;
      })

      // Legacy toggle
      .addCase(toggleAvailabilityThunk.fulfilled, (state, action) => {
        state.isAvailable = action.payload;
      });
  },
});

export const {
  setAmbulanceId,
  setAvailability,
  setCurrentRequest,
  setActiveAssignment,
  setGpsInterval,
  setEarnings,
  setTodayTrips,
  clearError,
  setDeploymentFromPush,
} = driverSlice.actions;

export default driverSlice.reducer;
