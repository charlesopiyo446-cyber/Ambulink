import {createSlice, PayloadAction, createAsyncThunk} from '@reduxjs/toolkit';
import apiClient from '../../services/api';

export interface Request {
  id: number;
  status: string;
  emergency_type?: string;
  scene_lat: number;
  scene_lng: number;
  scene_address?: string;
  created_at: string;
  ambulance_id?: number;
  driver_id?: number;
  client_phone?: string;
}

interface RequestsState {
  activeRequest: Request | null;
  requestHistory: Request[];
  loading: boolean;
  error: string | null;
}

const initialState: RequestsState = {
  activeRequest: null,
  requestHistory: [],
  loading: false,
  error: null,
};

export const createEmergencyThunk = createAsyncThunk(
  'requests/createEmergency',
  async (
    data: {scene_lat: number; scene_lng: number; accuracy_m?: number; emergency_type?: string},
    {rejectWithValue}
  ) => {
    try {
      const response = await apiClient.post('/requests/emergency', {
        scene_lat: data.scene_lat,
        scene_lng: data.scene_lng,
        scene_accuracy_m: data.accuracy_m,
        emergency_type: data.emergency_type ?? 'general',
        ambulances_needed: 1,
      });
      return response.data.data as {requestId: number; status: string};
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to create emergency request');
    }
  }
);

export const acceptRequestThunk = createAsyncThunk(
  'requests/accept',
  async ({requestId}: {requestId: number}, {rejectWithValue}) => {
    try {
      const response = await apiClient.patch(`/requests/${requestId}/driver-accept`);
      return response.data.data;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to accept request');
    }
  }
);

export const declineRequestThunk = createAsyncThunk(
  'requests/decline',
  async (requestId: number, {rejectWithValue}) => {
    try {
      await apiClient.patch(`/requests/${requestId}/driver-decline`);
      return requestId;
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.message || 'Failed to decline request');
    }
  }
);

const requestsSlice = createSlice({
  name: 'requests',
  initialState,
  reducers: {
    setActiveRequest: (state, action: PayloadAction<Request | null>) => {
      state.activeRequest = action.payload;
    },
    updateActiveRequestStatus: (state, action: PayloadAction<string>) => {
      if (state.activeRequest) {
        state.activeRequest.status = action.payload;
      }
    },
    setRequestHistory: (state, action: PayloadAction<Request[]>) => {
      state.requestHistory = action.payload;
    },
    addToHistory: (state, action: PayloadAction<Request>) => {
      state.requestHistory.unshift(action.payload);
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.loading = action.payload;
    },
    setError: (state, action: PayloadAction<string | null>) => {
      state.error = action.payload;
    },
    clearError: state => {
      state.error = null;
    },
  },
  extraReducers: builder => {
    builder
      .addCase(acceptRequestThunk.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(acceptRequestThunk.fulfilled, state => {
        state.loading = false;
      })
      .addCase(acceptRequestThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(declineRequestThunk.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(declineRequestThunk.fulfilled, state => {
        state.loading = false;
      })
      .addCase(declineRequestThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  },
});

export const {
  setActiveRequest,
  updateActiveRequestStatus,
  setRequestHistory,
  addToHistory,
  setLoading,
  setError,
  clearError,
} = requestsSlice.actions;

export default requestsSlice.reducer;
