import React, {useEffect, useRef} from 'react';
import {Platform, AppState, AppStateStatus, PermissionsAndroid} from 'react-native';
import {Provider, useDispatch, useSelector} from 'react-redux';
import {store, RootState, AppDispatch} from './redux/store';
import AppNavigator from './navigation/AppNavigator';
import {restoreSessionThunk, logoutThunk} from './redux/slices/authSlice';
import {restoreDeploymentThunk, setDeploymentFromPush, DeploymentInfo} from './redux/slices/driverSlice';
import fcmService from './services/fcmService';
import {ensureEmergencyChannel} from './services/alarmService';
import apiClient from './services/api';
import {GPS_INTERVALS, CLIENT_DORMANCY_MS, GPS_DISPLAY_ACCURACY_MAX_M} from './utils/constants';
import gpsService, {LocationData} from './services/gpsService';
import {initServerUrl} from './config/serverConfig';
import {mobileWsService} from './services/websocketService';
import approvalQueue from './services/approvalQueue';
import {navigationRef} from './navigation/navigationRef';
import ErrorBoundary from './components/ErrorBoundary';
import OfflineIndicator from './components/OfflineIndicator';

// RequestAlert is a NESTED screen (it lives inside the role's tab → stack:
// admin = Requests→RequestAlert, driver = Home→RequestAlert). A flat
// showRequestAlert(user?.role, …) from another tab (e.g. the Dashboard)
// SILENTLY DOES NOTHING — React Navigation only searches the current navigator and its
// ancestors, never a sibling tab's nested stack. That is why the emergency popup never
// opened even though the alert reached the app. Navigate to the nested target explicitly.
const showRequestAlert = (role: string | undefined, params: any): void => {
  if (!navigationRef.isReady()) return;
  const tab = role === 'driver' ? 'Home' : 'Requests';
  (navigationRef as any).navigate(tab, { screen: 'RequestAlert', params });
};

// ── Inner component so it can use redux hooks ────────────────────────────────
const AppInner: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const {isAuthenticated, user} = useSelector((state: RootState) => state.auth);
  const appState = useRef<AppStateStatus>(AppState.currentState);
  const clientGpsTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const dormancyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const deployPollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastDeployPostRef = useRef<number>(0);
  const deployPollBusy = useRef<boolean>(false);

  // Restore session on cold start — probe server URL first so API calls use the right host
  useEffect(() => {
    const init = async () => {
      await initServerUrl();
      dispatch(restoreSessionThunk());
    };
    init();
  }, [dispatch]);

  // WebSocket: connect when authenticated, disconnect on logout
  const token = useSelector((state: RootState) => state.auth.token);
  const actingTenantId = useSelector((state: RootState) => state.auth.actingTenantId);
  useEffect(() => {
    if (isAuthenticated && token) {
      mobileWsService.connect(token);
    } else {
      mobileWsService.disconnect();
    }
    return () => { mobileWsService.disconnect(); };
  }, [isAuthenticated, token]);

  // Super-admin: (un)watch the selected tenant's realtime channel whenever the
  // tenant context changes, so the live map tracks the chosen tenant's deployments.
  useEffect(() => {
    if (isAuthenticated) mobileWsService.watchTenant(actingTenantId ?? null);
  }, [isAuthenticated, actingTenantId]);

  // Handle push data payloads — called for foreground, background-tap, and cold-start.
  // `sound` is true only for FOREGROUND messages: in the background/quit state FCM
  // already played the channel siren, so re-displaying on tap/cold-start would
  // double-alarm.
  const handlePush = (msg: any, sound = false) => {
    const data = msg?.data ?? {};
    if (data.action === 'dispatch_request' && user?.role === 'driver') {
      // The full-screen RequestAlert screen shows the Accept/Decline UI and plays
      // the looping siren in-app (soundService). No extra notification needed here.
      if (navigationRef.isReady()) {
        showRequestAlert(user?.role, {
          requestId: Number(data.requestId),
          sceneLat: Number(data.sceneLat),
          sceneLng: Number(data.sceneLng),
          distance: Number(data.distanceKm) || 0,
          // Per spec Section 4.6.2: pass road distance and ETA from dispatch engine
          roadDistanceKm: data.roadDistanceKm ? Number(data.roadDistanceKm) : null,
          etaMinutes: data.etaMinutes ? Number(data.etaMinutes) : null,
          emergencyType: data.emergencyType || 'general',
          notes: data.notes || '',
          clientName: data.clientName || '',
          sceneLabel: data.sceneLabel || '',
          requestType: 'emergency',
        });
      }
      return;
    }
    if (data.action === 'scheduled_booking' && user?.role === 'driver') {
      if (navigationRef.isReady()) {
        showRequestAlert(user?.role, {
          requestId: Number(data.requestId),
          sceneLat: Number(data.sceneLat),
          sceneLng: Number(data.sceneLng),
          distance: 0,
          emergencyType: 'scheduled',
          requestType: 'non_emergency',
          scheduledTime: data.scheduledTime || '',
          destinationAddress: data.destinationAddress || '',
        });
      }
      return;
    }
    // Admin emergency alert via FCM (reliable fallback for the WebSocket, which
    // admins previously relied on alone). Opens the admin Accept/Decline screen.
    if (data.action === 'admin_alert') {
      const adminRoles = ['hospital_admin', 'hospital_sysadmin'];
      if (adminRoles.includes(user?.role as string) && navigationRef.isReady() && data.requestId) {
        const r = navigationRef.getCurrentRoute();
        const showing = r?.name === 'RequestAlert' && Number((r.params as any)?.requestId) === Number(data.requestId);
        if (!showing) showRequestAlert(user?.role, { requestId: Number(data.requestId) });
      }
      return;
    }
    // Driver accepted (UC-C19 Step 2): deep-link the client to live tracking.
    // The backend sends action 'driver_accepted'; 'ambulance_accepted' is kept as
    // an alias so older/other notification sources still route correctly.
    if ((data.action === 'driver_accepted' || data.action === 'ambulance_accepted') && user?.role === 'client') {
      // RequestTracking is NESTED in the client's Home tab stack — a flat
      // navigate('RequestTracking') silently no-ops from any other tab (same nested-
      // navigation trap as RequestAlert). Target the nested screen explicitly so the
      // client is taken to live tracking regardless of which tab they're on.
      if (navigationRef.isReady() && data.requestId) {
        (navigationRef as any).navigate('Home', { screen: 'RequestTracking', params: { requestId: Number(data.requestId) } });
      }
      return;
    }
    if (data.action === 'deployment_started' && user?.role === 'driver') {
      const info: DeploymentInfo = {
        deploymentId: Number(data.deploymentId),
        ambulanceId: Number(data.ambulanceId),
        tenantId: Number(data.tenantId),
        plateNumber: data.plateNumber,
        model: data.model,
        deployedAt: data.deployedAt || new Date().toISOString(),
        gpsIntervalMs: Number(data.gpsIntervalMs) || GPS_INTERVALS.DEPLOYMENT,
      };
      dispatch(setDeploymentFromPush(info));
      gpsService.startTracking(info.gpsIntervalMs, 'deployment').catch(() => {});
    }
  };

  // FCM setup once authenticated
  useEffect(() => {
    if (!isAuthenticated || !user) return;

    const setupFcm = async () => {
      await fcmService.requestPermission();
      // Create the emergency siren channel so both FCM (background) and our own
      // foreground/WebSocket alarms play the bundled ambulance siren.
      await ensureEmergencyChannel();
      await fcmService.registerToken().catch(() => {});

      // Handle app opened from quit state via notification tap (no re-alarm)
      const initial = await fcmService.getInitialNotification();
      if (initial) handlePush(initial, false);
    };
    setupFcm().catch(() => {});

    // Foreground FCM messages — sound the alarm (FCM won't auto-display in foreground)
    const unsubForeground = fcmService.onMessage(msg => handlePush(msg, true));
    // Background: user taps notification while app is in background (already sounded)
    const unsubOpened = fcmService.onNotificationOpened(msg => handlePush(msg, false));
    return () => {
      unsubForeground();
      unsubOpened();
    };
  }, [isAuthenticated, user]);

  // Real-time emergency interrupt over WebSocket (spec Section 4.2.1).
  // The backend fans a NEW emergency out to the assigned driver (emergency_dispatch)
  // and to that ambulance's tenant admins (emergency_admin_alert) the instant the
  // assignment is created. This is FCM-INDEPENDENT, so the alert pops even on a
  // LAN/USB build with no push token. Each handler force-navigates the RequestAlert
  // screen OVER whatever the user is doing; the screen returns to the previous task
  // via goBack() on accept/decline/expire. A guard prevents double-navigation when
  // FCM delivers the same dispatch in parallel.
  useEffect(() => {
    if (!isAuthenticated || !user) return;

    const alreadyShowing = (reqId: any) => {
      const r = navigationRef.getCurrentRoute();
      return r?.name === 'RequestAlert' && Number((r.params as any)?.requestId) === Number(reqId);
    };

    const onDriverDispatch = (d: any) => {
      if (user.role !== 'driver' || !d?.requestId) return;
      if (!navigationRef.isReady()) return;
      if (alreadyShowing(d.requestId)) return;
      // Navigating to RequestAlert shows the Accept/Decline UI and starts the
      // in-app looping siren (soundService) — that is the foreground alarm.
      showRequestAlert(user?.role, {
        requestId: Number(d.requestId),
        sceneLat: Number(d.sceneLat),
        sceneLng: Number(d.sceneLng),
        distance: Number(d.distanceKm) || 0,
        roadDistanceKm: d.roadDistanceKm != null ? Number(d.roadDistanceKm) : null,
        etaMinutes: d.etaMinutes != null ? Number(d.etaMinutes) : null,
        emergencyType: d.emergencyType || 'general',
        notes: d.notes || '',
        clientName: d.clientName || '',
        sceneLabel: d.sceneLabel || '',
        requestType: d.requestType || 'emergency',
      });
    };

    const onAdminAlert = (d: any) => {
      const adminRoles = ['hospital_admin', 'hospital_sysadmin'];
      if (!adminRoles.includes(user.role as string) || !d?.requestId) return;
      // Add to the prioritized approval queue so concurrent emergencies are handled
      // oldest-first (not lost when a newer one arrives). Then show the most urgent.
      approvalQueue.add(Number(d.requestId), !!d.requiresApproval);
      if (!navigationRef.isReady()) return;
      const head = approvalQueue.head();
      if (!head || alreadyShowing(head.requestId)) return;
      // Admins get NO FCM for new emergencies — navigating to the alert screen
      // shows Approve/Decline and starts the in-app siren (their foreground alarm).
      showRequestAlert(user?.role, {
        requestId: head.requestId,
        requiresApproval: head.requiresApproval,
      });
    };

    // First-admin-wins / escalated / cancelled → drop it from the queue everywhere.
    const onApprovalClosed = (d: any) => {
      if (d?.requestId != null) approvalQueue.remove(Number(d.requestId));
    };

    mobileWsService.on('emergency_dispatch', onDriverDispatch);
    mobileWsService.on('emergency_admin_alert', onAdminAlert);
    mobileWsService.on('approval_closed', onApprovalClosed);
    return () => {
      mobileWsService.off('emergency_dispatch', onDriverDispatch);
      mobileWsService.off('emergency_admin_alert', onAdminAlert);
      mobileWsService.off('approval_closed', onApprovalClosed);
    };
  }, [isAuthenticated, user]);

  // Reconnect/foreground reconciliation for admins: a WebSocket emergency_admin_alert can
  // be MISSED during a network blip (and there's no FCM for admin alerts). So whenever an
  // admin (re)opens or foregrounds the app, pull any still-pending approvals from the
  // server and re-surface them — a missed emergency is recovered instead of silently
  // waiting to escalate away.
  useEffect(() => {
    if (!isAuthenticated || !user) return;
    if (!['hospital_admin', 'hospital_sysadmin'].includes(user.role as string)) return;

    const reconcileApprovals = async () => {
      try {
        const res = await apiClient.get('/requests/approvals/pending');
        const list = res.data?.data?.approvals ?? [];
        if (!Array.isArray(list) || list.length === 0) return;
        list.forEach((a: any) => approvalQueue.add(Number(a.requestId), true));
        if (!navigationRef.isReady()) return;
        const head = approvalQueue.head();
        const cur = navigationRef.getCurrentRoute();
        const showing = cur?.name === 'RequestAlert' && Number((cur.params as any)?.requestId) === Number(head?.requestId);
        if (head && !showing) {
          showRequestAlert(user?.role, { requestId: head.requestId, requiresApproval: head.requiresApproval });
        }
      } catch (_) {}
    };

    reconcileApprovals(); // on login / app mount / re-auth
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') reconcileApprovals(); });
    // Self-healing poll (every 10 s): the real-time WebSocket alert can be missed when
    // the live socket is flaky (cellular / ngrok / network switch), which left the admin
    // hearing the siren/notification but never seeing the approval popup. This HTTP poll
    // is transport-independent (works wherever login works) and surfaces any still-pending
    // approval within ~10 s regardless of WS state. The alreadyShowing guard above stops
    // it from re-navigating once the popup is up, so it never spams the screen.
    const poll = setInterval(reconcileApprovals, 10000);
    return () => { sub.remove(); clearInterval(poll); };
  }, [isAuthenticated, user]);

  // Restore driver deployment on startup
  useEffect(() => {
    if (isAuthenticated && user?.role === 'driver') {
      dispatch(restoreDeploymentThunk());
    }
  }, [isAuthenticated, user?.role]);

  // Deployment GPS → backend while driver is deployed and idle (no active trip).
  // Two independent post paths for reliability:
  //   1. Native foreground-service 'LocationUpdate' events (battery-efficient).
  //   2. A JS interval poller using getCurrentPosition — a fallback that guarantees
  //      pings even if the native broadcast→JS bridge is throttled by the OS, so the
  //      ambulance reliably appears on the fleet map.
  // A shared dedupe window stops the two paths from double-posting.
  const {isDeployed, ambulanceId} = useSelector((state: RootState) => state.driver);
  useEffect(() => {
    // Only a logged-in DRIVER may post to the driver-only /location/update endpoint.
    if (!isDeployed || !ambulanceId || user?.role !== 'driver') {
      gpsService.removeLocationListener('deployment');
      if (deployPollTimer.current) { clearInterval(deployPollTimer.current); deployPollTimer.current = null; }
      return;
    }

    const intervalMs = GPS_INTERVALS.DEPLOYMENT;

    const postDeploymentLocation = async (
      lat: number, lng: number, accuracy: number, heading: number, speedMs: number,
    ) => {
      // Skip only wildly coarse fixes; post approximate ones so a deployed unit still
      // gets a fleet-map pin (backend stores up to GPS_DISPLAY_ACCURACY_MAX_M).
      if (accuracy > GPS_DISPLAY_ACCURACY_MAX_M) return;
      // Don't fight the trip GPS: while a trip is active the NavigationScreen
      // 'navigation' listener owns the pings and reports the real driver_state.
      const active = store.getState().driver.activeAssignment;
      if (active && ['accepted', 'en_route', 'on_scene', 'on_board', 'transporting'].includes(active.status)) {
        return;
      }
      // Dedupe: if a ping went out within ~70% of the interval, skip this one.
      const now = Date.now();
      if (now - lastDeployPostRef.current < intervalMs * 0.7) return;
      lastDeployPostRef.current = now;
      try {
        await apiClient.post('/location/update', {
          ambulanceId,
          lat,
          lng,
          heading: heading || 0,
          speed_kmh: Math.round((speedMs || 0) * 3.6 * 10) / 10, // m/s → km/h
          accuracy_m: accuracy,
          ts: Math.floor(now / 1000),
          driver_state: 'available',
        });
      } catch {
        // Allow the next tick to retry promptly.
        lastDeployPostRef.current = 0;
      }
    };

    // Path 1: native foreground-service location events (battery-efficient).
    gpsService.addLocationListener('deployment', (location: LocationData) => {
      postDeploymentLocation(location.lat, location.lng, location.accuracy, location.heading, location.speed);
    });

    // Path 2: JS interval poller fallback — guarantees pings even if the native
    // broadcast→JS bridge is throttled by the OS.
    const poll = async () => {
      if (deployPollBusy.current) return;
      deployPollBusy.current = true;
      try {
        const loc = await gpsService.getCurrentPosition();
        await postDeploymentLocation(loc.lat, loc.lng, loc.accuracy, loc.heading, loc.speed);
      } catch {
        /* no fix this tick — try again next interval */
      } finally {
        deployPollBusy.current = false;
      }
    };
    poll(); // fire one immediately so the unit appears on the map fast
    deployPollTimer.current = setInterval(poll, intervalMs);

    return () => {
      gpsService.removeLocationListener('deployment');
      if (deployPollTimer.current) { clearInterval(deployPollTimer.current); deployPollTimer.current = null; }
    };
  }, [isDeployed, ambulanceId, user?.role]);

  // WebSocket deployment_started — fleet-manager remote deploy. Mirrors the FCM
  // path but works on localhost/LAN with no valid FCM token, so a managed deploy
  // reliably starts the driver's GPS instead of depending on push delivery.
  useEffect(() => {
    if (!isAuthenticated || user?.role !== 'driver') return;
    const handler = (data: any) => {
      const info: DeploymentInfo = {
        deploymentId: Number(data.deploymentId),
        ambulanceId: Number(data.ambulanceId),
        tenantId: Number(data.tenantId) || Number((user as any)?.tenantId) || 0,
        plateNumber: data.plateNumber,
        model: data.model,
        deployedAt: data.deployedAt || new Date().toISOString(),
        gpsIntervalMs: Number(data.gpsIntervalMs) || GPS_INTERVALS.DEPLOYMENT,
      };
      dispatch(setDeploymentFromPush(info));
      gpsService.startTracking(info.gpsIntervalMs, 'deployment').catch(() => {});
    };
    mobileWsService.on('deployment_started', handler);
    return () => mobileWsService.off('deployment_started', handler);
  }, [isAuthenticated, user?.role, dispatch]);

  // Client GPS session management
  useEffect(() => {
    if (!isAuthenticated || user?.role !== 'client') return;

    let trackingStarted = false;

    const requestPermissionAndTrack = async (): Promise<boolean> => {
      if (Platform.OS === 'android') {
        const already = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION
        );
        if (!already) {
          const result = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
            {
              title: 'Location Permission Required',
              message: 'AMBULINK needs your location to dispatch ambulances to you.',
              buttonNeutral: 'Ask Later',
              buttonNegative: 'Deny',
              buttonPositive: 'Allow',
            }
          );
          if (result !== PermissionsAndroid.RESULTS.GRANTED) return false;
        }
      }
      return true;
    };

    const startClientTracking = async () => {
      try {
        const granted = await requestPermissionAndTrack();
        if (!granted) return;
        await apiClient.post('/client/session/start', {
          deviceModel: Platform.OS,
        });
        await gpsService.startTracking(GPS_INTERVALS.CLIENT_IDLE, 'client');
        trackingStarted = true;
        scheduleClientGps();
        scheduleDormancyStop();
      } catch {}
    };

    const scheduleClientGps = () => {
      if (clientGpsTimer.current) clearInterval(clientGpsTimer.current);
      clientGpsTimer.current = setInterval(async () => {
        try {
          const loc = await gpsService.getCurrentPosition();
          await apiClient.post('/client/location', {
            lat: loc.lat,
            lng: loc.lng,
            accuracy_m: loc.accuracy,
          });
          // During an active emergency, push real-time position to assigned drivers
          const activeRequest = store.getState().requests.activeRequest;
          if (activeRequest && ['accepted', 'in_progress', 'transporting'].includes(activeRequest.status)) {
            apiClient.post('/location/client-update', {
              requestId: activeRequest.id,
              lat: loc.lat,
              lng: loc.lng,
              accuracy_m: loc.accuracy,
              ts: Math.floor(Date.now() / 1000),
            }).catch(() => {});
          }
          // Reset dormancy timer on each successful ping
          scheduleDormancyStop();
        } catch {}
      }, GPS_INTERVALS.CLIENT_IDLE);
    };

    const scheduleDormancyStop = () => {
      if (dormancyTimer.current) clearTimeout(dormancyTimer.current);
      dormancyTimer.current = setTimeout(async () => {
        try {
          await gpsService.stopTracking();
          await apiClient.post('/client/session/end').catch(() => {});
        } catch {}
      }, CLIENT_DORMANCY_MS);
    };

    const handleAppStateChange = (nextState: AppStateStatus) => {
      if (appState.current.match(/inactive|background/) && nextState === 'active') {
        // Retry tracking startup if it was skipped due to missing permission
        if (!trackingStarted) {
          startClientTracking();
        } else {
          scheduleDormancyStop();
        }
      }
      appState.current = nextState;
    };

    startClientTracking();
    const sub = AppState.addEventListener('change', handleAppStateChange);

    return () => {
      sub.remove();
      if (clientGpsTimer.current) clearInterval(clientGpsTimer.current);
      if (dormancyTimer.current) clearTimeout(dormancyTimer.current);
      gpsService.stopTracking().catch(() => {});
      apiClient.post('/client/session/end').catch(() => {});
    };
  }, [isAuthenticated, user?.role]);

  return <AppNavigator />;
};

// ── Root export with Redux Provider ─────────────────────────────────────────
export default function App() {
  return (
    <ErrorBoundary>
      <Provider store={store}>
        <OfflineIndicator />
        <AppInner />
      </Provider>
    </ErrorBoundary>
  );
}
