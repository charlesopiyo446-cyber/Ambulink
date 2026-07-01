import React, { useState, useEffect, useRef, useCallback } from 'react';
import MapViewComponent from 'react-native-maps';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Modal, ScrollView, ActivityIndicator, Linking } from 'react-native';
import { useNavigation, RouteProp, useRoute } from '@react-navigation/native';
import { useDispatch, useSelector } from 'react-redux';
import MapView from '../../components/MapView';
import { Polyline, Marker } from 'react-native-maps';
import ClientMarker from '../../components/ClientMarker';
import AmbulanceMarker from '../../components/AmbulanceMarker';
import { useUpdateDriverStatusMutation } from '../../redux/api/endpoints';
import { setActiveAssignment } from '../../redux/slices/driverSlice';
import { RootState, AppDispatch } from '../../redux/store';
import gpsService, { LocationData } from '../../services/gpsService';
import { mobileWsService } from '../../services/websocketService';
import apiClient from '../../services/api';
import offlineService from '../../services/offlineService';
import NetInfo from '@react-native-community/netinfo';
import { COLORS, FONTS, SIZES, GPS_INTERVALS, GPS_DISPLAY_ACCURACY_MAX_M } from '../../utils/constants';
import { num, isValidCoord } from '../../utils/coords';
import LoadingSpinner from '../../components/LoadingSpinner';
import usePermissions from '../../hooks/usePermissions';

type RouteParams = {
  Navigation: { requestId: number };
};

const STATUS_STEPS: Record<string, { label: string; next: string }> = {
  en_route: { label: 'Arrived at Scene', next: 'on_scene' },
  on_scene: { label: 'Patient On Board', next: 'on_board' },
  on_board: { label: 'Arrived at Hospital — Complete', next: 'completed' },
};

const STATUS_LABELS: Record<string, string> = {
  en_route: 'EN ROUTE TO SCENE',
  on_scene: 'AT SCENE',
  on_board: 'TRANSPORTING PATIENT',
  completed: 'TRIP COMPLETED',
};

// Decode Google Maps encoded polyline to coordinate array
const decodePolyline = (encoded: string): { latitude: number; longitude: number }[] => {
  const coords: { latitude: number; longitude: number }[] = [];
  let index = 0, lat = 0, lng = 0;
  while (index < encoded.length) {
    let b: number, shift = 0, result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lat += (result & 1) ? ~(result >> 1) : (result >> 1);
    shift = 0; result = 0;
    do { b = encoded.charCodeAt(index++) - 63; result |= (b & 0x1f) << shift; shift += 5; } while (b >= 0x20);
    lng += (result & 1) ? ~(result >> 1) : (result >> 1);
    coords.push({ latitude: lat / 1e5, longitude: lng / 1e5 });
  }
  return coords;
};

const NavigationScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'Navigation'>>();
  const { requestId } = route.params;
  const activeAssignment = useSelector((state: RootState) => state.driver.activeAssignment);

  const ambulanceId = useSelector((state: RootState) => state.driver.ambulanceId);
  const ambulanceIdRef = useRef(ambulanceId);
  useEffect(() => { ambulanceIdRef.current = ambulanceId; }, [ambulanceId]);

  const [updateStatus] = useUpdateDriverStatusMutation();
  const [currentStatus, setCurrentStatus] = useState(activeAssignment?.status ?? 'en_route');
  const currentStatusRef = useRef(currentStatus);
  useEffect(() => { currentStatusRef.current = currentStatus; }, [currentStatus]);
  const [loading, setLoading] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [clientPosition, setClientPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [routeCoords, setRouteCoords] = useState<{ latitude: number; longitude: number }[]>([]);
  const [driverPosition, setDriverPosition] = useState<{ lat: number; lng: number } | null>(null);
  const [routeDistance, setRouteDistance] = useState<string | null>(null);
  const [routeDuration, setRouteDuration] = useState<string | null>(null);
  const [totalDistanceKm, setTotalDistanceKm] = useState<number | null>(null);
  const [remainingDistanceKm, setRemainingDistanceKm] = useState<number | null>(null);
  // True while a trip transition is queued offline awaiting reconnect (network blip).
  const [queuedSync, setQueuedSync] = useState(false);
  const lastRouteFetch = useRef<{ lat: number; lng: number } | null>(null);
  const mapRef = useRef<MapViewComponent>(null);
  const { requestBackgroundPermission } = usePermissions();

  // Destination HOSPITAL (chosen at pickup). While transporting, the live route goes
  // ambulance → hospital instead of ambulance → scene.
  interface Hospital { id: number; name: string; lat: number; lng: number; services: string[]; distanceKm: number | null; canTreat: boolean; specialised?: boolean; }
  const [destination, setDestination] = useState<{ lat: number; lng: number; name: string } | null>(null);
  const destinationRef = useRef<{ lat: number; lng: number; name: string } | null>(null);
  useEffect(() => { destinationRef.current = destination; }, [destination]);
  // Reflect the offline trip-status queue: badge shows while items are pending, clears
  // automatically once they sync on reconnect.
  useEffect(() => {
    const t = setInterval(async () => {
      try { setQueuedSync((await offlineService.getStatusQueueLength()) > 0); } catch (_) {}
    }, 5000);
    return () => clearInterval(t);
  }, []);
  const [showHospitalPicker, setShowHospitalPicker] = useState(false);
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [recommended, setRecommended] = useState<Hospital | null>(null);
  const [pickerLoading, setPickerLoading] = useState(false);

  const fetchRoute = useCallback(async (driverLat: number, driverLng: number) => {
    if (!activeAssignment) return;
    // Target = the destination HOSPITAL once the patient is on board, else the scene.
    const dest = destinationRef.current;
    const destLat = dest ? dest.lat : activeAssignment.scene_lat;
    const destLng = dest ? dest.lng : activeAssignment.scene_lng;
    if (destLat == null || destLng == null) return;
    try {
      // Use the backend directions proxy (Routes API enabled, key kept server-side).
      // The mobile Maps key is application-restricted and cannot be used for plain
      // REST fetches to the Directions API.
      const res = await apiClient.get('/location/directions', {
        params: { originLat: driverLat, originLng: driverLng, destLat, destLng },
      });
      const data = res.data?.data;
      if (data?.encodedPolyline) {
        setRouteCoords(decodePolyline(data.encodedPolyline));
        if (data.distanceKm != null) {
          setRouteDistance(`${data.distanceKm} km`);
          setRemainingDistanceKm(data.distanceKm);
          setTotalDistanceKm(prev => prev ?? data.distanceKm);
        }
        if (data.etaMinutes != null) setRouteDuration(`${data.etaMinutes} min`);
      }
    } catch {}
  }, [activeAssignment]);

  // Load the hospital options when the picker opens: the system's recommendation for
  // this emergency type (specialised + nearest) plus the full ranked list to override.
  const openHospitalPicker = useCallback(async () => {
    setShowHospitalPicker(true);
    setPickerLoading(true);
    try {
      const origin = driverPosition || (activeAssignment ? { lat: num(activeAssignment.scene_lat), lng: num(activeAssignment.scene_lng) } : null);
      const et = activeAssignment?.emergency_type || 'general';
      const q = origin ? `?emergencyType=${et}&lat=${origin.lat}&lng=${origin.lng}` : `?emergencyType=${et}`;
      const [recRes, listRes] = await Promise.all([
        apiClient.get(`/hospitals/recommend${q}`),
        apiClient.get(`/hospitals${q}`),
      ]);
      setRecommended(recRes.data?.data?.hospital ?? null);
      setHospitals(listRes.data?.data?.hospitals ?? []);
    } catch {
      Alert.alert('Hospitals unavailable', 'Could not load the hospital list. You can still proceed and set it later.');
    } finally {
      setPickerLoading(false);
    }
  }, [driverPosition, activeAssignment]);

  // Driver chose a destination hospital → persist it (server fans out to client/admin),
  // switch the live route to it, and reframe the map.
  const chooseHospital = useCallback(async (h: Hospital) => {
    try {
      await apiClient.patch(`/requests/${requestId}/destination`, { hospitalTenantId: h.id });
      const dest = { lat: num(h.lat), lng: num(h.lng), name: h.name };
      setDestination(dest);
      destinationRef.current = dest;
      setShowHospitalPicker(false);
      setRouteCoords([]); setTotalDistanceKm(null); setRemainingDistanceKm(null);
      lastRouteFetch.current = null;
      if (driverPosition) fetchRoute(driverPosition.lat, driverPosition.lng);
    } catch (e: any) {
      Alert.alert('Error', e?.response?.data?.error?.message || 'Could not set the destination hospital');
    }
  }, [requestId, driverPosition, fetchRoute]);

  useEffect(() => {
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {
      const offline = !(state.isConnected && state.isInternetReachable);
      setIsOffline(offline);
      if (!offline) {
        offlineService.syncGpsQueue().catch(() => {});
      }
    });
    return () => unsubscribeNetInfo();
  }, []);

  // Per spec Section 4.5: map navigation status to GPS ping interval
  const getGpsInterval = (status: string): number => {
    switch (status) {
      case 'en_route':   return GPS_INTERVALS.EN_ROUTE;     // 5 s
      case 'on_scene':   return GPS_INTERVALS.ON_SCENE;     // 15 s
      case 'on_board':   return GPS_INTERVALS.TRANSPORTING; // 5 s
      case 'completed':  return GPS_INTERVALS.COMPLETED;    // 30 s
      default:           return GPS_INTERVALS.EN_ROUTE;
    }
  };

  // Map navigation status to the driver_state enum the backend expects (spec Section 5.4)
  const toDriverState = (status: string): string => {
    switch (status) {
      case 'en_route': return 'en_route';
      case 'on_scene': return 'on_scene';
      case 'on_board': return 'transporting';
      case 'completed': return 'completed';
      default: return 'en_route';
    }
  };

  useEffect(() => {
    requestBackgroundPermission().catch(() => {});
    // Start at EN_ROUTE (5 s) — driver just accepted
    gpsService.startTracking(GPS_INTERVALS.EN_ROUTE, 'trip');

    gpsService.addLocationListener('navigation', async (location: LocationData) => {
      setDriverPosition({ lat: location.lat, lng: location.lng });
      // NOTE: camera framing is handled by the fit-to-bounds effect below so that
      // BOTH the ambulance and the patient stay visible — we intentionally do NOT
      // hard-recenter on the driver here (that would push the client off-screen).

      // Re-fetch route every ~200 m of movement while en route
      const prev = lastRouteFetch.current;
      if (!prev || Math.abs(location.lat - prev.lat) > 0.002 || Math.abs(location.lng - prev.lng) > 0.002) {
        lastRouteFetch.current = { lat: location.lat, lng: location.lng };
        // Recompute the live route while driving to the scene (en_route) AND while
        // transporting the patient to the hospital (on_board, once a destination is set).
        if (currentStatusRef.current === 'en_route' ||
            (currentStatusRef.current === 'on_board' && destinationRef.current)) {
          fetchRoute(location.lat, location.lng);
        }
      }

      // Send GPS update with driver_state (spec Section 5.4); queue locally if offline.
      // Accept fixes up to the display ceiling so indoor/Wi-Fi fixes during a trip still
      // reach the client tracking + fleet maps (approximate beats no position).
      if (ambulanceIdRef.current && location.accuracy <= GPS_DISPLAY_ACCURACY_MAX_M) {
        const payload = {
          ambulanceId: ambulanceIdRef.current,
          lat: location.lat,
          lng: location.lng,
          heading: location.heading,
          speed_kmh: Math.round(location.speed * 3.6 * 10) / 10,
          accuracy_m: location.accuracy,
          ts: Math.floor(Date.now() / 1000),
          driver_state: toDriverState(currentStatusRef.current),
        };
        try {
          const net = await NetInfo.fetch();
          if (net.isConnected && net.isInternetReachable) {
            await apiClient.post('/location/update', payload);
            offlineService.syncGpsQueue().catch(() => {});
          } else {
            await offlineService.queueGpsUpdate(payload);
          }
        } catch (_) {
          offlineService.queueGpsUpdate(payload).catch(() => {});
        }
      }
    });

    return () => {
      gpsService.removeLocationListener('navigation');
    };
  }, []);

  // Subscribe to real-time client position via WebSocket
  useEffect(() => {
    const handleClientMoved = (data: any) => {
      setClientPosition({ lat: data.lat, lng: data.lng });
    };
    mobileWsService.on('client_moved', handleClientMoved);
    return () => mobileWsService.off('client_moved', handleClientMoved);
  }, []);

  // Fetch initial route once driver position is known
  useEffect(() => {
    if (driverPosition && currentStatus === 'en_route' && routeCoords.length === 0) {
      fetchRoute(driverPosition.lat, driverPosition.lng);
    }
  }, [driverPosition, currentStatus]);

  // Keep BOTH the ambulance and the patient (and the route between them) framed on
  // screen in real time. Prefer the full route polyline; otherwise fit the two
  // points. Re-fits as the ambulance moves so it zooms in naturally on approach.
  useEffect(() => {
    if (!mapRef.current) return;
    const pts: { latitude: number; longitude: number }[] = [];
    if (routeCoords.length > 1) {
      pts.push(...routeCoords);
    } else {
      if (driverPosition) pts.push({ latitude: num(driverPosition.lat), longitude: num(driverPosition.lng) });
      if (activeAssignment && isValidCoord(activeAssignment.scene_lat, activeAssignment.scene_lng)) {
        pts.push({ latitude: num(activeAssignment.scene_lat), longitude: num(activeAssignment.scene_lng) });
      }
      if (clientPosition) pts.push({ latitude: num(clientPosition.lat), longitude: num(clientPosition.lng) });
    }
    if (pts.length >= 2) {
      mapRef.current.fitToCoordinates(pts, {
        edgePadding: { top: 140, right: 90, bottom: 220, left: 90 },
        animated: true,
      });
    }
  }, [routeCoords, driverPosition, clientPosition, activeAssignment]);

  // Apply a trip transition to the local UI (called on success AND when we've queued the
  // transition offline, so the driver's screen advances even during a network blip).
  const applyStatusLocally = async (nextStatus: string) => {
    setCurrentStatus(nextStatus);
    if (nextStatus !== 'en_route') setRouteCoords([]);
    if (activeAssignment) {
      dispatch(setActiveAssignment({ ...activeAssignment, status: nextStatus }));
    }
    // Per spec Section 4.5: switch GPS ping interval when driver changes operational state
    if (nextStatus === 'completed') {
      await gpsService.stopTracking();
      (navigation as any).navigate('TripComplete', { requestId });
    } else {
      await gpsService.startTracking(getGpsInterval(nextStatus), 'trip');
    }
    // Patient just boarded → choose the destination hospital so the system can route
    // the ambulance there (auto-recommended by emergency type, or manually overridden).
    if (nextStatus === 'on_board' && !destinationRef.current) {
      openHospitalPicker();
    }
  };

  const handleStatusUpdate = async (nextStatus: string) => {
    setLoading(true);
    try {
      await updateStatus({ requestId, status: nextStatus }).unwrap();
      await applyStatusLocally(nextStatus);
    } catch (error: any) {
      // RTK Query network/timeout errors surface as FETCH_ERROR / TIMEOUT_ERROR (or 5xx).
      // A real rejection (4xx invalid transition) keeps the hard error.
      const st = error?.status;
      const isNetwork = st === 'FETCH_ERROR' || st === 'TIMEOUT_ERROR' || (typeof st === 'number' && st >= 500);
      if (isNetwork) {
        // Don't lose the transition: queue it for replay on reconnect and advance the UI
        // optimistically so the driver can keep working through the trip.
        await offlineService.queueStatusUpdate({ requestId, status: nextStatus });
        await applyStatusLocally(nextStatus);
        setQueuedSync(true);
        Alert.alert('Saved offline', `"${step?.label || nextStatus}" will sync automatically when your connection returns.`);
      } else {
        Alert.alert('Error', error?.data?.error?.message || error.message || 'Failed to update status');
      }
    } finally {
      setLoading(false);
    }
  };

  const step = STATUS_STEPS[currentStatus];

  // The Google road route snaps its endpoints to the nearest road, which can sit
  // some distance from the exact ambulance/patient points (especially off-road).
  // Draw connector segments from the ambulance marker → road route → patient marker
  // so the line visibly JOINS both, instead of floating with a gap.
  const driverCoord = driverPosition
    ? { latitude: num(driverPosition.lat), longitude: num(driverPosition.lng) }
    : null;
  const sceneCoord = activeAssignment && isValidCoord(activeAssignment.scene_lat, activeAssignment.scene_lng)
    ? { latitude: num(activeAssignment.scene_lat), longitude: num(activeAssignment.scene_lng) }
    : null;
  // While transporting the patient, the route END is the destination hospital.
  const transporting = currentStatus === 'on_board';
  const targetCoord = (transporting && destination)
    ? { latitude: num(destination.lat), longitude: num(destination.lng) }
    : sceneCoord;
  const connectedRoute = routeCoords.length > 0
    ? [...(driverCoord ? [driverCoord] : []), ...routeCoords, ...(targetCoord ? [targetCoord] : [])]
    : (driverCoord && targetCoord ? [driverCoord, targetCoord] : []);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        style={styles.map}
        showsUserLocation
        initialRegion={
          activeAssignment && isValidCoord(activeAssignment.scene_lat, activeAssignment.scene_lng)
            ? {
                latitude: num(activeAssignment.scene_lat),
                longitude: num(activeAssignment.scene_lng),
                latitudeDelta: 0.05,
                longitudeDelta: 0.05,
              }
            : undefined
        }
      >
        {/* Scene / patient location as a human figure */}
        {activeAssignment && (
          <ClientMarker
            latitude={activeAssignment.scene_lat}
            longitude={activeAssignment.scene_lng}
            title="Emergency Scene"
          />
        )}

        {/* Client's real-time position (moves as client moves) as a human figure */}
        {clientPosition && (
          <ClientMarker
            latitude={clientPosition.lat}
            longitude={clientPosition.lng}
            title="Client"
            label="Client"
          />
        )}

        {/* Driver's own ambulance at live GPS (vehicle image, not just a dot) */}
        {driverPosition && (
          <AmbulanceMarker
            ambulanceId={ambulanceId ?? 0}
            latitude={driverPosition.lat}
            longitude={driverPosition.lng}
            status={currentStatus === 'on_board' ? 'transporting' : 'en_route'}
          />
        )}

        {/* Destination HOSPITAL marker (shown once chosen) */}
        {destination && isValidCoord(destination.lat, destination.lng) && (
          <Marker
            coordinate={{ latitude: num(destination.lat), longitude: num(destination.lng) }}
            title={destination.name}
            description="Destination hospital"
            pinColor="#16A34A"
          />
        )}

        {/* Live route — to the scene while en route, to the hospital while transporting */}
        {connectedRoute.length > 1 && (
          <Polyline
            coordinates={connectedRoute}
            strokeColor={transporting ? '#16A34A' : COLORS.primary}
            strokeWidth={4}
            lineDashPattern={[0]}
          />
        )}
      </MapView>

      <View style={[styles.statusBar, transporting && destination && { backgroundColor: '#15803D' }]}>
        <Text style={styles.statusText}>
          {transporting && destination
            ? `TRANSPORTING → ${destination.name}`
            : STATUS_LABELS[currentStatus] || currentStatus.replace(/_/g, ' ').toUpperCase()}
        </Text>
        {/* Distance + ETA shown while en route to scene AND while transporting to hospital */}
        {(currentStatus === 'en_route' || (transporting && destination)) && (routeDistance || routeDuration) && (
          <Text style={styles.statusSub}>
            {[routeDistance, routeDuration].filter(Boolean).join(' · ')}
          </Text>
        )}
        {transporting && !destination && (
          <TouchableOpacity onPress={openHospitalPicker} style={styles.pickHospitalBtn}>
            <Text style={styles.pickHospitalText}>⛟ Choose destination hospital</Text>
          </TouchableOpacity>
        )}
        {/* Distance progress bar — only show while en route with distance data */}
        {currentStatus === 'en_route' && totalDistanceKm != null && remainingDistanceKm != null && (
          <View style={styles.progressContainer}>
            <View style={styles.progressTrack}>
              <View
                style={[
                  styles.progressFill,
                  {
                    width: `${Math.min(
                      100,
                      Math.max(0, ((totalDistanceKm - remainingDistanceKm) / totalDistanceKm) * 100),
                    )}%`,
                  },
                ]}
              />
            </View>
            <Text style={styles.progressLabel}>
              {remainingDistanceKm.toFixed(1)} km remaining
            </Text>
          </View>
        )}
      </View>

      {step && (
        <View style={styles.buttonContainer}>
          {/* Voice contact with the patient — essential when GPS is imprecise or the
              scene is hard to find. Uses the client phone returned on driver-accept. */}
          {activeAssignment?.client_phone ? (
            <TouchableOpacity
              style={styles.callBtn}
              onPress={() => Linking.openURL(`tel:${activeAssignment.client_phone}`)}
              activeOpacity={0.85}
            >
              <Text style={styles.callBtnText}>📞 Call Patient</Text>
            </TouchableOpacity>
          ) : null}
          <TouchableOpacity
            style={[styles.button, loading && styles.disabled]}
            onPress={() => handleStatusUpdate(step.next)}
            disabled={loading}
            activeOpacity={0.85}
          >
            <Text style={styles.buttonText}>{step.label}</Text>
          </TouchableOpacity>
        </View>
      )}

      {/* Offline banner */}
      {isOffline && (
        <View style={styles.offlineBanner}>
          <Text style={styles.offlineBannerText}>Offline Mode — GPS updates queued, will sync when connection returns</Text>
        </View>
      )}

      {/* Trip transition saved offline, awaiting reconnect */}
      {queuedSync && (
        <View style={styles.syncBanner}>
          <Text style={styles.syncBannerText}>↻ Trip update saved offline — syncing when connection returns</Text>
        </View>
      )}

      {/* Destination hospital picker */}
      <Modal visible={showHospitalPicker} transparent animationType="slide" onRequestClose={() => setShowHospitalPicker(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Where to take the patient?</Text>
            <Text style={styles.modalSub}>
              Recommended for {activeAssignment?.emergency_type || 'this'} emergency — the system routes you there. You can pick another.
            </Text>
            {pickerLoading ? (
              <ActivityIndicator style={{ marginVertical: 24 }} color={COLORS.primary} />
            ) : (
              <ScrollView style={{ maxHeight: 360 }}>
                {recommended && (
                  <TouchableOpacity style={[styles.hospCard, styles.hospRecommended]} onPress={() => chooseHospital(recommended as any)}>
                    <Text style={styles.hospRecTag}>★ RECOMMENDED</Text>
                    <Text style={styles.hospName}>{recommended.name}</Text>
                    <Text style={styles.hospMeta}>
                      {recommended.distanceKm != null ? `${recommended.distanceKm} km · ` : ''}
                      {recommended.specialised ? 'specialised for this case' : 'can treat this case'}
                    </Text>
                    <Text style={styles.hospServices} numberOfLines={1}>{(recommended.services || []).join(' · ')}</Text>
                  </TouchableOpacity>
                )}
                {hospitals.filter(h => !recommended || h.id !== recommended.id).map(h => (
                  <TouchableOpacity key={h.id} style={styles.hospCard} onPress={() => chooseHospital(h)}>
                    <Text style={styles.hospName}>{h.name}</Text>
                    <Text style={styles.hospMeta}>
                      {h.distanceKm != null ? `${h.distanceKm} km` : ''}
                      {h.canTreat ? '' : '  ·  ⚠ limited services for this case'}
                    </Text>
                    <Text style={styles.hospServices} numberOfLines={1}>{(h.services || []).join(' · ')}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            )}
            <TouchableOpacity style={styles.modalCancel} onPress={() => setShowHospitalPicker(false)}>
              <Text style={styles.modalCancelText}>Decide later</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {loading && <LoadingSpinner fullScreen />}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  clientMarker: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F59E0B',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: '#fff',
    elevation: 4,
  },
  clientMarkerText: { fontSize: 18 },
  statusBar: {
    position: 'absolute',
    top: SIZES.padding,
    left: SIZES.padding,
    right: SIZES.padding,
    backgroundColor: COLORS.primary,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  statusText: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  statusSub: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 2,
  },
  progressContainer: {
    width: '100%',
    marginTop: 8,
    alignItems: 'center',
  },
  progressTrack: {
    width: '100%',
    height: 8,
    backgroundColor: 'rgba(255,255,255,0.3)',
    borderRadius: 4,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#fff',
    borderRadius: 4,
  },
  progressLabel: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: 'rgba(255,255,255,0.85)',
    marginTop: 3,
  },
  buttonContainer: {
    position: 'absolute',
    bottom: SIZES.padding * 2,
    left: SIZES.padding,
    right: SIZES.padding,
  },
  callBtn: {
    height: 48,
    backgroundColor: '#1D4ED8',
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
    marginBottom: SIZES.padding,
  },
  callBtnText: {
    color: '#fff',
    fontFamily: FONTS.bold,
    fontSize: 16,
  },
  button: {
    height: 56,
    backgroundColor: COLORS.success,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  disabled: { opacity: 0.6 },
  offlineBanner: {
    position: 'absolute',
    bottom: 90,
    left: SIZES.padding,
    right: SIZES.padding,
    backgroundColor: '#EF4444',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 6,
  },
  syncBanner: {
    position: 'absolute',
    bottom: 132,
    left: SIZES.padding,
    right: SIZES.padding,
    backgroundColor: '#D97706',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 6,
  },
  syncBannerText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: '#fff',
    textAlign: 'center',
  },
  offlineBannerText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: '#fff',
    textAlign: 'center',
  },
  buttonText: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  pickHospitalBtn: {
    marginTop: 8,
    backgroundColor: 'rgba(255,255,255,0.18)',
    borderRadius: SIZES.borderRadius,
    paddingVertical: 8,
    paddingHorizontal: 14,
  },
  pickHospitalText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 14 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: SIZES.padding * 2,
    paddingBottom: SIZES.padding * 3,
  },
  modalTitle: { fontSize: 20, fontFamily: FONTS.bold, color: COLORS.text, textAlign: 'center' },
  modalSub: { fontSize: 13, fontFamily: FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', marginTop: 4, marginBottom: SIZES.padding },
  hospCard: {
    borderWidth: 1, borderColor: COLORS.border, borderRadius: SIZES.borderRadius,
    padding: SIZES.padding, marginBottom: SIZES.padding * 0.75, backgroundColor: '#fafafa',
  },
  hospRecommended: { borderColor: '#16A34A', backgroundColor: '#F0FDF4', borderWidth: 2 },
  hospRecTag: { fontSize: 11, fontFamily: FONTS.bold, color: '#16A34A', marginBottom: 2 },
  hospName: { fontSize: 16, fontFamily: FONTS.bold, color: COLORS.text },
  hospMeta: { fontSize: 13, fontFamily: FONTS.medium, color: COLORS.textSecondary, marginTop: 2 },
  hospServices: { fontSize: 11, fontFamily: FONTS.regular, color: COLORS.textSecondary, marginTop: 3 },
  modalCancel: { alignItems: 'center', paddingVertical: 12, marginTop: 4 },
  modalCancelText: { fontSize: 15, fontFamily: FONTS.medium, color: COLORS.textSecondary },
});

export default NavigationScreen;
