import {createApi, fetchBaseQuery, BaseQueryFn, FetchArgs, FetchBaseQueryError} from '@reduxjs/toolkit/query/react';
import {getApiBaseUrl} from '../../config/serverConfig';
import {getTokens, saveTokens, deleteTokens} from '../../utils/storage';
import {logout} from '../slices/authSlice';

/**
 * Build a fresh fetchBaseQuery for every request so the server URL
 * reflects whatever the user pinned in ServerSettings at runtime.
 */
const makeDynamicBaseQuery = () =>
  fetchBaseQuery({
    baseUrl: getApiBaseUrl(),
    prepareHeaders: async headers => {
      const tokens = await getTokens();
      if (tokens?.accessToken) {
        headers.set('Authorization', `Bearer ${tokens.accessToken}`);
      }
      return headers;
    },
  });

const baseQueryWithReauth: BaseQueryFn<string | FetchArgs, unknown, FetchBaseQueryError> = async (
  args,
  api,
  extraOptions,
) => {
  // Re-read the URL on every call — picks up USB/WiFi/custom URL changes
  const baseQuery = makeDynamicBaseQuery();
  let result = await baseQuery(args, api, extraOptions);

  if (result.error?.status === 401) {
    const tokens = await getTokens();

    if (tokens?.refreshToken) {
      const refreshQuery = makeDynamicBaseQuery();
      const refreshResult = await refreshQuery(
        {
          url: '/auth/refresh',
          method: 'POST',
          body: {refreshToken: tokens.refreshToken},
        },
        api,
        extraOptions,
      );

      if (refreshResult.data) {
        const newData = (refreshResult.data as any).data;
        const newAccessToken = newData?.accessToken;
        const newRefreshToken = newData?.refreshToken ?? tokens.refreshToken;

        if (newAccessToken) {
          await saveTokens(newAccessToken, newRefreshToken);
          result = await makeDynamicBaseQuery()(args, api, extraOptions);
        } else {
          await deleteTokens();
          api.dispatch(logout());
        }
      } else {
        await deleteTokens();
        api.dispatch(logout());
      }
    } else {
      await deleteTokens();
      api.dispatch(logout());
    }
  }

  return result;
};

export const apiSlice = createApi({
  reducerPath: 'api',
  baseQuery: baseQueryWithReauth,
  tagTypes: ['Request', 'Ambulance', 'Driver', 'User', 'Report', 'Notification', 'Incident', 'Tenant'],
  endpoints: () => ({}),
});
