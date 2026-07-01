import { apiSlice } from './apiSlice';

export const extendedApiSlice = apiSlice.injectEndpoints({
  endpoints: (builder) => ({
    // Requests
    createEmergencyRequest: builder.mutation({
      query: (data) => ({
        url: '/requests/emergency',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['Request'],
    }),
    createNonEmergencyRequest: builder.mutation({
      query: (data) => ({
        url: '/requests/non-emergency',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['Request'],
    }),
    getRequest: builder.query({
      query: (id) => `/requests/${id}`,
      providesTags: (result, error, id) => [{ type: 'Request', id }],
    }),
    listRequests: builder.query({
      query: (params) => ({
        url: '/requests',
        params,
      }),
      providesTags: ['Request'],
    }),
    acceptRequest: builder.mutation({
      query: ({ requestId, ...data }) => ({
        url: `/requests/${requestId}/accept`,
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: ['Request'],
    }),
    declineRequest: builder.mutation({
      query: (requestId) => ({
        url: `/requests/${requestId}/decline`,
        method: 'PATCH',
      }),
      invalidatesTags: ['Request'],
    }),
    cancelRequest: builder.mutation({
      query: (requestId) => ({
        url: `/requests/${requestId}/cancel`,
        method: 'PATCH',
      }),
      invalidatesTags: ['Request'],
    }),
    updateDriverStatus: builder.mutation({
      query: ({ requestId, status, vehicleIssues }) => ({
        url: `/requests/${requestId}/driver-status`,
        method: 'PATCH',
        body: { status, ...(vehicleIssues ? { vehicleIssues } : {}) },
      }),
      invalidatesTags: ['Request'],
    }),

    // Location
    updateLocation: builder.mutation({
      query: (data) => ({
        url: '/location/update',
        method: 'POST',
        body: data,
      }),
    }),
    getAmbulanceLocation: builder.query({
      query: (ambulanceId) => `/location/ambulance/${ambulanceId}`,
    }),
    getFleet: builder.query({
      query: () => '/location/fleet',
      providesTags: ['Ambulance'],
    }),

    // Ambulances
    listAmbulances: builder.query({
      query: (params) => ({
        url: '/ambulances',
        params,
      }),
      providesTags: ['Ambulance'],
    }),
    getAmbulance: builder.query({
      query: (id) => `/ambulances/${id}`,
      providesTags: (result, error, id) => [{ type: 'Ambulance', id }],
    }),
    updateAmbulance: builder.mutation({
      query: ({ id, ...data }) => ({
        url: `/ambulances/${id}`,
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: (result, error, { id }) => [{ type: 'Ambulance', id }],
    }),
    assignDriver: builder.mutation({
      query: ({ ambulanceId, driverId }) => ({
        url: `/ambulances/${ambulanceId}/assign-driver`,
        method: 'PATCH',
        body: { driverId },
      }),
      invalidatesTags: ['Ambulance', 'Driver'],
    }),

    // Drivers
    listDrivers: builder.query({
      query: (params) => ({
        url: '/users',
        params: { ...params, role: 'driver' },
      }),
      providesTags: ['Driver'],
    }),
    getAvailableDrivers: builder.query({
      query: () => '/ambulances/available',
      providesTags: ['Driver'],
    }),
    getDriverEarnings: builder.query({
      query: (params) => ({
        url: '/reports/driver-earnings',
        params,
      }),
    }),

    // Reports
    getDashboardMetrics: builder.query({
      query: () => '/reports/dispatch-metrics',
      providesTags: ['Report'],
    }),
    getDriverPerformance: builder.query({
      query: ({ driverId, ...rest }) => ({
        url: `/reports/driver-performance/${driverId}`,
        params: rest,
      }),
      providesTags: ['Report'],
    }),
    getSLAViolations: builder.query({
      query: (params) => ({
        url: '/reports/sla-violations',
        params,
      }),
      providesTags: ['Report'],
    }),

    // User
    getProfile: builder.query({
      query: () => '/users/me',
      providesTags: ['User'],
    }),
    updateProfile: builder.mutation({
      query: (data) => ({
        url: '/users/me',
        method: 'PATCH',
        body: data,
      }),
      invalidatesTags: ['User'],
    }),
    listUsers: builder.query({
      query: (params) => ({
        url: '/users',
        params,
      }),
      providesTags: ['User'],
    }),

    // Feedback & Ratings
    submitFeedback: builder.mutation({
      query: ({ requestId, ...data }) => ({
        url: `/requests/${requestId}/feedback`,
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['Request'],
    }),

    // Notifications
    getNotifications: builder.query({
      query: (params) => ({
        url: '/notifications',
        params,
      }),
      providesTags: ['Notification'],
    }),
    markNotificationRead: builder.mutation({
      query: (id) => ({
        url: `/notifications/${id}/read`,
        method: 'PATCH',
      }),
      invalidatesTags: ['Notification'],
    }),
    markAllNotificationsRead: builder.mutation({
      query: () => ({
        url: '/notifications/read-all',
        method: 'PATCH',
      }),
      invalidatesTags: ['Notification'],
    }),

    // Tenants
    listTenants: builder.query({
      query: () => '/tenants',
      providesTags: ['Tenant'],
    }),

    // Incident Reports (driver)
    createIncidentReport: builder.mutation({
      query: (data) => ({
        url: '/incidents',
        method: 'POST',
        body: data,
      }),
      invalidatesTags: ['Incident'],
    }),
    getDriverIncidents: builder.query({
      query: (params) => ({
        url: '/incidents',
        params,
      }),
      providesTags: ['Incident'],
    }),
  }),
});

export const {
  useCreateEmergencyRequestMutation,
  useCreateNonEmergencyRequestMutation,
  useGetRequestQuery,
  useListRequestsQuery,
  useAcceptRequestMutation,
  useDeclineRequestMutation,
  useCancelRequestMutation,
  useUpdateDriverStatusMutation,
  useUpdateLocationMutation,
  useGetAmbulanceLocationQuery,
  useGetFleetQuery,
  useListAmbulancesQuery,
  useGetAmbulanceQuery,
  useUpdateAmbulanceMutation,
  useAssignDriverMutation,
  useListDriversQuery,
  useGetAvailableDriversQuery,
  useGetDriverEarningsQuery,
  useGetDashboardMetricsQuery,
  useGetDriverPerformanceQuery,
  useGetSLAViolationsQuery,
  useGetProfileQuery,
  useUpdateProfileMutation,
  useListUsersQuery,
  useSubmitFeedbackMutation,
  useGetNotificationsQuery,
  useMarkNotificationReadMutation,
  useMarkAllNotificationsReadMutation,
  useCreateIncidentReportMutation,
  useGetDriverIncidentsQuery,
  useListTenantsQuery,
} = extendedApiSlice;
