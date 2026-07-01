/**
 * Auth Slice - Authentication State Management
 */

import {createSlice, PayloadAction, createAsyncThunk} from '@reduxjs/toolkit';
import apiClient from '../../services/api';
import {saveTokens, deleteTokens, saveUser, getUser, getTokens, deleteUser, saveActingTenant, getActingTenant, clearActingTenantStorage} from '../../utils/storage';

interface User {
  id: number;
  role: string;
  fullName: string;
  phone: string;
  tenantId?: number;
}

interface AuthState {
  user: User | null;
  token: string | null;
  isAuthenticated: boolean;
  loading: boolean;
  error: string | null;
  // Super-admin tenant context (the tenant the SA is currently acting as).
  actingTenantId: number | null;
  actingTenantName: string | null;
}

const initialState: AuthState = {
  user: null,
  token: null,
  isAuthenticated: false,
  loading: false,
  error: null,
  actingTenantId: null,
  actingTenantName: null,
};

// Async thunk for restoring session from secure storage
export const restoreSessionThunk = createAsyncThunk(
  'auth/restoreSession',
  async (_, {rejectWithValue}) => {
    try {
      const [tokens, user] = await Promise.all([getTokens(), getUser()]);
      if (!tokens?.accessToken || !user) {
        return rejectWithValue('No stored session');
      }
      // Restore a previously-selected super-admin tenant context, if any.
      const actingTenant = user?.role === 'super_admin' ? await getActingTenant() : null;
      return {user, token: tokens.accessToken, actingTenant};
    } catch (error: any) {
      return rejectWithValue('Session restore failed');
    }
  }
);

// Async thunk for login
export const loginThunk = createAsyncThunk(
  'auth/login',
  async (credentials: {phone: string; password: string}, {rejectWithValue}) => {
    try {
      console.log('[LOGIN] baseURL:', apiClient.defaults.baseURL, 'phone:', credentials.phone);
      const response = await apiClient.post('/auth/login', credentials);
      const {user, accessToken, refreshToken} = response.data.data;
      await Promise.all([saveTokens(accessToken, refreshToken), saveUser(user)]);
      return {user, token: accessToken};
    } catch (error: any) {
      console.log('[LOGIN] error:', error?.code, error?.message, error?.response?.status);
      return rejectWithValue(error.response?.data?.error?.message || error.response?.data?.message || error.message || 'Login failed');
    }
  }
);

// Async thunk for OTP verification
export const verifyOTPThunk = createAsyncThunk(
  'auth/verifyOTP',
  async (credentials: {phone: string; otp: string}, {rejectWithValue}) => {
    try {
      const response = await apiClient.post('/auth/verify-otp', credentials);
      const {user, accessToken, refreshToken} = response.data.data;
      if (accessToken) {
        await saveTokens(accessToken, refreshToken);
      }
      return {user, token: accessToken};
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.error?.message || error.response?.data?.message || 'OTP verification failed');
    }
  }
);

// Async thunk for resending OTP
export const resendOTPThunk = createAsyncThunk(
  'auth/resendOTP',
  async (data: {phone: string}, {rejectWithValue}) => {
    try {
      await apiClient.post('/auth/resend-otp', data);
    } catch (error: any) {
      return rejectWithValue(error.response?.data?.error?.message || error.response?.data?.message || 'Failed to resend OTP');
    }
  }
);

// Async thunk for logout
export const logoutThunk = createAsyncThunk(
  'auth/logout',
  async (_, {rejectWithValue}) => {
    try {
      await apiClient.post('/auth/logout');
    } catch (error: any) {
      console.error('Logout error:', error);
    } finally {
      await Promise.all([deleteTokens(), deleteUser()]);
    }
  }
);

const authSlice = createSlice({
  name: 'auth',
  initialState,
  reducers: {
    setCredentials: (
      state,
      action: PayloadAction<{user: User; token: string}>,
    ) => {
      state.user = action.payload.user;
      state.token = action.payload.token;
      state.isAuthenticated = true;
      state.error = null;
    },
    logout: state => {
      state.user = null;
      state.token = null;
      state.isAuthenticated = false;
      state.error = null;
      state.actingTenantId = null;
      state.actingTenantName = null;
      clearActingTenantStorage();
    },
    setLoading: (state, action: PayloadAction<boolean>) => {
      state.loading = action.payload;
    },
    clearError: state => {
      state.error = null;
    },
    // Super-admin selects which tenant to act as (full access + live map scope).
    setActingTenant: (state, action: PayloadAction<{id: number; name: string}>) => {
      state.actingTenantId = action.payload.id;
      state.actingTenantName = action.payload.name;
      saveActingTenant(action.payload.id, action.payload.name);
    },
    clearActingTenant: state => {
      state.actingTenantId = null;
      state.actingTenantName = null;
      clearActingTenantStorage();
    },
  },
  extraReducers: builder => {
    builder
      .addCase(restoreSessionThunk.fulfilled, (state, action) => {
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.isAuthenticated = true;
        if (action.payload.actingTenant) {
          state.actingTenantId = action.payload.actingTenant.id;
          state.actingTenantName = action.payload.actingTenant.name;
        }
      })
      .addCase(restoreSessionThunk.rejected, state => {
        state.isAuthenticated = false;
      })
      .addCase(loginThunk.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(loginThunk.fulfilled, (state, action) => {
        state.loading = false;
        state.user = action.payload.user;
        state.token = action.payload.token;
        state.isAuthenticated = true;
        state.error = null;
      })
      .addCase(loginThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(logoutThunk.fulfilled, state => {
        state.user = null;
        state.token = null;
        state.isAuthenticated = false;
        state.error = null;
        state.actingTenantId = null;
        state.actingTenantName = null;
      })
      .addCase(verifyOTPThunk.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(verifyOTPThunk.fulfilled, (state, action) => {
        state.loading = false;
        if (action.payload?.user) {
          state.user = action.payload.user;
          state.token = action.payload.token;
          state.isAuthenticated = true;
        }
        state.error = null;
      })
      .addCase(verifyOTPThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      })
      .addCase(resendOTPThunk.pending, state => {
        state.loading = true;
        state.error = null;
      })
      .addCase(resendOTPThunk.fulfilled, state => {
        state.loading = false;
      })
      .addCase(resendOTPThunk.rejected, (state, action) => {
        state.loading = false;
        state.error = action.payload as string;
      });
  },
});

export const {setCredentials, logout, setLoading, clearError, setActingTenant, clearActingTenant} = authSlice.actions;
export default authSlice.reducer;
