import * as Keychain from 'react-native-keychain';
import AsyncStorage from '@react-native-async-storage/async-storage';
import type {DeploymentInfo} from '../redux/slices/driverSlice';

const TOKEN_KEY = 'ambulink_tokens';
const USER_KEY = 'ambulink_user';
const DEPLOYMENT_KEY = 'ambulink_deployment';
const ACTING_TENANT_KEY = 'ambulink_acting_tenant';

/**
 * Save authentication tokens securely
 */
export const saveTokens = async (
  accessToken: string,
  refreshToken: string
): Promise<void> => {
  try {
    await Keychain.setGenericPassword(
      'ambulink_tokens',
      JSON.stringify({accessToken, refreshToken}),
      {
        service: TOKEN_KEY,
        accessible: Keychain.ACCESSIBLE.WHEN_UNLOCKED,
      }
    );
  } catch (error) {
    console.error('Failed to save tokens:', error);
    throw error;
  }
};

/**
 * Get authentication tokens
 */
export const getTokens = async (): Promise<{
  accessToken: string;
  refreshToken: string;
} | null> => {
  try {
    const credentials = await Keychain.getGenericPassword({service: TOKEN_KEY});
    if (credentials) {
      return JSON.parse(credentials.password);
    }
    return null;
  } catch (error) {
    console.error('Failed to get tokens:', error);
    return null;
  }
};

/**
 * Delete authentication tokens
 */
export const deleteTokens = async (): Promise<void> => {
  try {
    await Keychain.resetGenericPassword({service: TOKEN_KEY});
  } catch (error) {
    console.error('Failed to delete tokens:', error);
    throw error;
  }
};

/**
 * Save user data
 */
export const saveUser = async (user: any): Promise<void> => {
  try {
    await AsyncStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch (error) {
    console.error('Failed to save user:', error);
    throw error;
  }
};

/**
 * Get user data
 */
export const getUser = async (): Promise<any | null> => {
  try {
    const userData = await AsyncStorage.getItem(USER_KEY);
    return userData ? JSON.parse(userData) : null;
  } catch (error) {
    console.error('Failed to get user:', error);
    return null;
  }
};

/**
 * Delete user data
 */
export const deleteUser = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(USER_KEY);
  } catch (error) {
    console.error('Failed to delete user:', error);
    throw error;
  }
};

export const saveDeployment = async (deployment: DeploymentInfo): Promise<void> => {
  try {
    await AsyncStorage.setItem(DEPLOYMENT_KEY, JSON.stringify(deployment));
  } catch (error) {
    console.error('Failed to save deployment:', error);
    throw error;
  }
};

export const getDeployment = async (): Promise<DeploymentInfo | null> => {
  try {
    const raw = await AsyncStorage.getItem(DEPLOYMENT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    console.error('Failed to get deployment:', error);
    return null;
  }
};

export const clearDeployment = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(DEPLOYMENT_KEY);
  } catch (error) {
    console.error('Failed to clear deployment:', error);
    throw error;
  }
};

/** Super-admin acting-tenant context (persisted so it survives app restarts). */
export const saveActingTenant = async (id: number, name: string): Promise<void> => {
  try {
    await AsyncStorage.setItem(ACTING_TENANT_KEY, JSON.stringify({id, name}));
  } catch (error) {
    console.error('Failed to save acting tenant:', error);
  }
};

export const getActingTenant = async (): Promise<{id: number; name: string} | null> => {
  try {
    const raw = await AsyncStorage.getItem(ACTING_TENANT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (error) {
    return null;
  }
};

export const clearActingTenantStorage = async (): Promise<void> => {
  try {
    await AsyncStorage.removeItem(ACTING_TENANT_KEY);
  } catch (error) {
    /* ignore */
  }
};
