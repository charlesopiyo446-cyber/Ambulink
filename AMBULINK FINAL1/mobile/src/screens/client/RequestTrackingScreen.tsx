import React, { useEffect, useRef, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Alert, ScrollView, Linking } from 'react-native';
import { RouteProp, useRoute, useNavigation } from '@react-navigation/native';
import MapView from '../../components/MapView';
import { Polyline, Marker } from 'react-native-maps';
import ClientMarker from '../../components/ClientMarker';
import AmbulanceMarker from '../../components/AmbulanceMarker';
import { useGetRequestQuery, useCancelRequestMutation } from '../../redux/api/endpoints';
import firebaseService, { FirebaseAmbulance } from '../../services/firebaseService';
import { mobileWsService } from '../../services/websocketService';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import { num, isValidCoord } from '../../utils/coords';
import LoadingSpinner from '../../components/LoadingSpinner';
import StatusBadge from '../../components/StatusBadge';

type RouteParams = {
  RequestTracking: { requestId: number };
};

// Colors for multiple ambulances — index-based
const AMBULANCE_COLORS = ['#3B82F6', '#10B981', '#F59E0B', '#A855F7', '#F97316'];

// Decode a Google Maps encoded polyline to a coordinate array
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

const STATUS_TEXT: Record<string, string> = {
  pending: 'Finding nearest ambulance...',
  in_progress: 'Ambulance is on the way',
  transporting: 'On the way to hospital',
  completed: 'Trip completed — you are safe',
  cancelled: 'Request was cancelled',
  cancelled_admin: 'Request was cancelled by admin',
};

interface AssignmentInfo {
  id: number;
  ambulance_id: number;
  driver_name?: string;
  driver_phone?: string;
  plate_number?: string;
  status: string;
  road_duration_s?: number;
}

const RequestTrackingScreen: React.FC = () => {
  const route = useRoute<RouteProp<RouteParams, 'RequestTracking'>>();
  const navigation = useNavigation();
  const { requestId } = route.params;
  // Self-healing safety net: a WebSocket event can be missed (reconnect) or never arrive
  // for a request that started as pending_no_units (no assignment to subscribe to yet),
  // which would freeze this screen. Poll every 12s until the trip is terminal so the
  // screen always reflects reality (assigned ambulance + live status) regardless of WS.
  const [pollMs, setPollMs] = useState(12000);
  const { data, isLoading, refetch } = useGetRequestQuery(requestId, { pollingInterval: pollMs });
  const [cancelRequest, { isLoading: cancelling }] = useCancelRequestMutation();
  useEffect(() => {
    const st = (data as any)?.status;
    setPollMs(st === 'completed' || st === 'cancelled' || st === 'cancelled_admin' ? 0 : 12000);
  }, [(data as any)?.status]);

  // Multi-ambulance live positions keyed by ambulance_id
  const [ambulanceLocs, setAmbulanceLocs] = useState<Record<number, FirebaseAmbulance>>({});
  const [wsStatus, setWsStatus] = useState<string | null>(null);
  const subscribedIds = useRef<Set<number>>(new Set());
  // Ambulance ids assigned to this request — used to filter WebSocket position events
  const assignedIds = useRef<Set<number>>(new Set());
  // Live route polyline (primary ambulance → scene), per spec §4.6.1
  const [routeCoords, setRouteCoords] = useState<{ latitude: number; longitude: number }[]>([]);
  // Live road distance + ETA from the nearest ambulance to the scene — recomputed
  // each time the ambulance moves so the client sees the gap closing in real time
  // (not the frozen dispatch-time figure). Per spec §4.6.1.
  const [liveDistanceKm, setLiveDistanceKm] = useState<number | null>(null);
  const [liveEtaMin, setLiveEtaMin] = useState<number | null>(null);
  const lastRouteFetch = useRef<{ lat: number; lng: number } | null>(null);
  const mapRef = useRef<any>(null);

  // Keep BOTH the client's location and the approaching ambulance(s) — plus the
  // route between them — framed on screen as the ambulance moves in real time.
  const sceneLatDep = (data as any)?.data?.scene_lat;
  const sceneLngDep = (data as any)?.data?.scene_lng;
  useEffect(() => {
    if (!mapRef.current) return;
    const pts: { latitude: number; longitude: number }[] = [];
    if (routeCoords.length > 1) {
      pts.push(...routeCoords);
    } else {
      if (isValidCoord(sceneLatDep, sceneLngDep)) {
        pts.push({ latitude: num(sceneLatDep), longitude: num(sceneLngDep) });
      }
      Object.values(ambulanceLocs).forEach((l: any) => {
        if (isValidCoord(l?.lat, l?.lng)) pts.push({ latitude: num(l.lat), longitude: num(l.lng) });
      });
    }
    if (pts.length >= 2) {
      mapRef.current.fitToCoordinates(pts, {
        edgePadding: { top: 120, right: 80, bottom: 160, left: 80 },
        animated: true,
      });
    }
  }, [routeCoords, ambulanceLocs, sceneLatDep, sceneLngDep]);

  // PRIMARY transport (spec 4.6): the backend pushes 'ambulance_moved' to the
  // client for the ambulance assigned to their active request.
  useEffect(() => {
    const handleAmbulanceMoved = (d: any) => {
      const id = Number(d.ambulanceId ?? d.ambulance_id);
      if (!id || !assignedIds.current.has(id)) return;
      setAmbulanceLocs(prev => ({
        ...prev,
        [id]: {
          ...(prev[id] || {}),
          ambulance_id: id,
          lat: d.lat,
          lng: d.lng,
          heading: d.heading ?? 0,
          speed: d.speed_kmh ?? d.speed ?? 0,
          status: d.status ?? prev[id]?.status ?? 'en_route',
          updated_at: d.ts ? d.ts * 1000 : Date.now(),
        } as FirebaseAmbulance,
      }));
    };
    mobileWsService.on('ambulance_moved', handleAmbulanceMoved);
    return () => mobileWsService.off('ambulance_moved', handleAmbulanceMoved);
  }, []);

  // Subscribe to WebSocket request_updated
  useEffect(() => {
    const handleRequestUpdated = (eventData: any) => {
      if (eventData?.requestId === requestId || eventData?.requestId === String(requestId)) {
        if (eventData.status) setWsStatus(eventData.status);
        refetch();
      }
    };
    mobileWsService.on('request_updated', handleRequestUpdated);
    return () => mobileWsService.off('request_updated', handleRequestUpdated);
  }, [requestId, refetch]);

  // Destination hospital chosen by the driver → refetch so the map draws the hospital
  // marker + ambulance→hospital route.
  useEffect(() => {
    const onDest = (d: any) => { if (Number(d?.requestId) === Number(requestId)) refetch(); };
    mobileWsService.on('destination_set', onDest);
    return () => mobileWsService.off('destination_set', onDest);
  }, [requestId, refetch]);

  // Subscribe to each assigned ambulance from the REST response
  const request = (data as any)?.data;
  const assignments: AssignmentInfo[] = request?.assignments ?? [];

  useEffect(() => {
    // Keep the WebSocket filter in sync with the current assignment list
    assignedIds.current = new Set(assignments.map((a: AssignmentInfo) => a.ambulance_id));
    assignments.forEach((a: AssignmentInfo) => {
      if (!subscribedIds.current.has(a.ambulance_id)) {
        subscribedIds.current.add(a.ambulance_id);
        firebaseService.subscribeToAmbulance(a.ambulance_id, (loc) => {
          if (loc) {
            setAmbulanceLocs(prev => ({ ...prev, [a.ambulance_id]: loc }));
          }
        });
      }
    });
    // Unsubscribe ambulances no longer in list
    const currentIds = new Set(assignments.map((a: AssignmentInfo) => a.ambulance_id));
    subscribedIds.current.forEach(id => {
      if (!currentIds.has(id)) {
        firebaseService.unsubscribeFromAmbulance(id);
        subscribedIds.current.delete(id);
      }
    });
  }, [assignments.length]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      subscribedIds.current.forEach(id => firebaseService.unsubscribeFromAmbulance(id));
      subscribedIds.current.clear();
    };
  }, []);

  // Draw a live road route from the primary ambulance to the scene (spec §4.6.1).
  // Uses the backend directions proxy; re-fetches as the ambulance moves (~200 m).
  const primaryAmbId = assignments[0]?.ambulance_id;
  const primaryLoc = primaryAmbId ? ambulanceLocs[primaryAmbId] : undefined;
  // Once the patient is on board, the ambulance is heading to the destination HOSPITAL,
  // so the client should see the route + ETA to the hospital, not back to the scene.
  const isTransporting = (wsStatus || request?.status) === 'transporting';
  const hospitalCoord = isValidCoord(request?.destination_lat, request?.destination_lng)
    ? { lat: num(request.destination_lat), lng: num(request.destination_lng), name: request?.destination_address || 'Hospital' }
    : null;
  const routeTarget = (isTransporting && hospitalCoord)
    ? { lat: hospitalCoord.lat, lng: hospitalCoord.lng }
    : (isValidCoord(request?.scene_lat, request?.scene_lng) ? { lat: num(request.scene_lat), lng: num(request.scene_lng) } : null);
  useEffect(() => {
    if (!primaryLoc || !routeTarget) {
      return;
    }
    const moved =
      !lastRouteFetch.current ||
      Math.abs(primaryLoc.lat - lastRouteFetch.current.lat) > 0.002 ||
      Math.abs(primaryLoc.lng - lastRouteFetch.current.lng) > 0.002;
    if (!moved) {
      return;
    }
    lastRouteFetch.current = { lat: primaryLoc.lat, lng: primaryLoc.lng };
    let cancelled = false;
    (async () => {
      try {
        const res = await apiClient.get('/location/directions', {
          params: {
            originLat: primaryLoc.lat,
            originLng: primaryLoc.lng,
            destLat: routeTarget.lat,
            destLng: routeTarget.lng,
          },
        });
        const dd = res.data?.data;
        if (!cancelled && dd) {
          if (dd.encodedPolyline) setRouteCoords(decodePolyline(dd.encodedPolyline));
          if (dd.distanceKm != null) setLiveDistanceKm(Number(dd.distanceKm));
          if (dd.etaMinutes != null) setLiveEtaMin(Number(dd.etaMinutes));
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [primaryLoc?.lat, primaryLoc?.lng, routeTarget?.lat, routeTarget?.lng]);

  // When the routing target flips scene → hospital (patient boarded), force an
  // immediate re-fetch so the client sees the hospital route without waiting for the
  // next ~200 m of movement.
  useEffect(() => { lastRouteFetch.current = null; }, [isTransporting, hospitalCoord?.lat]);

  const handleCancel = () => {
    Alert.alert(
      'Cancel Request',
      'Are you sure you want to cancel this request?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              await cancelRequest(requestId).unwrap();
              navigation.goBack();
            } catch (err: any) {
              Alert.alert('Error', err.message || 'Failed to cancel request');
            }
          },
        },
      ],
    );
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  const status = wsStatus || request?.status;
  const canCancel = status === 'pending' || status === 'in_progress';
  const isCompleted = status === 'completed';
  const hasAssignments = assignments.length > 0;

  // A non-emergency BOOKING is not auto-dispatched to the nearest unit — a hospital
  // admin assigns one — so it must NOT show the emergency "Finding nearest ambulance…"
  // copy. Use booking-appropriate wording instead.
  const isNonEmergency = request?.request_type === 'non_emergency';
  const displayStatusText = isNonEmergency
    ? (status === 'pending'
        ? (hasAssignments ? 'Ambulance assigned — awaiting driver confirmation' : 'Booking received — awaiting hospital assignment')
        : status === 'in_progress' ? 'Driver assigned — coming for your pickup'
        : status === 'transporting' ? 'On the way to your destination'
        : status === 'completed' ? 'Trip completed'
        : (STATUS_TEXT[status] || 'Processing your booking...'))
    // Emergency dual-confirm: while still 'pending' BUT an ambulance is already assigned,
    // the hospital has approved (Step 1) and we're awaiting the driver's confirm (Step 2).
    // Show that distinctly instead of a stuck "Finding nearest ambulance…".
    : (status === 'pending' && hasAssignments
        ? 'Hospital approved — connecting you with a driver…'
        : STATUS_TEXT[status] || 'Processing your request...');

  // Connect the road route to the actual markers so it visibly joins the
  // ambulance → (road route) → your location (the road route snaps its ends to the
  // nearest road, which can be some distance from the exact points).
  const sceneCoord = isValidCoord(request?.scene_lat, request?.scene_lng)
    ? { latitude: num(request.scene_lat), longitude: num(request.scene_lng) }
    : null;
  const ambCoord = primaryLoc && isValidCoord(primaryLoc.lat, primaryLoc.lng)
    ? { latitude: num(primaryLoc.lat), longitude: num(primaryLoc.lng) }
    : null;
  // During transport the route ends at the hospital; otherwise at the scene.
  const endCoord = (isTransporting && hospitalCoord)
    ? { latitude: hospitalCoord.lat, longitude: hospitalCoord.lng }
    : sceneCoord;
  const connectedRoute = routeCoords.length > 0
    ? [...(ambCoord ? [ambCoord] : []), ...routeCoords, ...(endCoord ? [endCoord] : [])]
    : (ambCoord && endCoord ? [ambCoord, endCoord] : []);

  return (
    <View style={styles.container}>
      <MapView
        ref={mapRef}
        initialRegion={
          isValidCoord(request?.scene_lat, request?.scene_lng)
            ? {
                latitude: num(request.scene_lat),
                longitude: num(request.scene_lng),
                latitudeDelta: 0.06,
                longitudeDelta: 0.06,
              }
            : undefined
        }
        style={hasAssignments ? styles.mapWithList : styles.map}
      >
        {/* Live road route: primary ambulance → scene (spec §4.6.1), connected to markers */}
        {connectedRoute.length > 1 && (
          <Polyline coordinates={connectedRoute} strokeColor={COLORS.primary} strokeWidth={4} />
        )}
        {/* Client's own location as a human figure */}
        <ClientMarker
          latitude={num(request?.scene_lat, NaN)}
          longitude={num(request?.scene_lng, NaN)}
          title="Your Location"
        />
        {/* Destination hospital (shown once the driver has chosen it) */}
        {hospitalCoord && (
          <Marker
            coordinate={{ latitude: hospitalCoord.lat, longitude: hospitalCoord.lng }}
            title={hospitalCoord.name}
            description="Destination hospital"
            pinColor="#16A34A"
          />
        )}
        {/* Assigned ambulances as vehicle images with plate + live status colour */}
        {assignments.map((a: AssignmentInfo) => {
          const loc = ambulanceLocs[a.ambulance_id];
          if (!loc) return null;
          return (
            <AmbulanceMarker
              key={`amb-${a.ambulance_id}`}
              ambulanceId={a.ambulance_id}
              latitude={loc.lat}
              longitude={loc.lng}
              heading={loc.heading}
              status={a.status === 'accepted' ? 'en_route' : (loc.status || a.status || 'en_route')}
              plateNumber={a.plate_number}
            />
          );
        })}
      </MapView>

      {/* Status header card */}
      <View style={styles.statusCard}>
        <StatusBadge status={status || 'pending'} />
        <Text style={styles.statusText}>
          {isTransporting && hospitalCoord
            ? `Transporting you to ${hospitalCoord.name}`
            : displayStatusText}
        </Text>
        {hasAssignments && !isTransporting && (
          <Text style={styles.subText}>
            {assignments.length} ambulance{assignments.length !== 1 ? 's' : ''} assigned
          </Text>
        )}
        {/* Live distance + ETA — to the approaching ambulance, or to the hospital while transporting */}
        {!isCompleted && liveDistanceKm != null && (
          <Text style={styles.liveDistance}>
            {isTransporting && hospitalCoord
              ? `🏥 ${liveDistanceKm.toFixed(1)} km to hospital`
              : `🚑 ${liveDistanceKm.toFixed(1)} km away`}
            {liveEtaMin != null ? ` · ETA ~${liveEtaMin} min` : ''}
          </Text>
        )}
      </View>

      {/* Bottom ambulance list (multi-ambulance) */}
      {hasAssignments && (
        <View style={styles.listContainer}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.scroll}>
            {assignments.map((a: AssignmentInfo, idx: number) => {
              const color = AMBULANCE_COLORS[idx % AMBULANCE_COLORS.length];
              const loc = ambulanceLocs[a.ambulance_id];
              // Primary (nearest) unit shows the LIVE ETA that updates as it drives;
              // others fall back to their dispatch-time road duration.
              const etaMin = (idx === 0 && liveEtaMin != null)
                ? liveEtaMin
                : (a.road_duration_s ? Math.round(a.road_duration_s / 60) : null);
              return (
                <View key={a.id} style={[styles.ambulanceCard, { borderLeftColor: color, borderLeftWidth: 4 }]}>
                  <View style={[styles.colorDot, { backgroundColor: color }]} />
                  <Text style={styles.cardTitle}>Ambulance {idx + 1}</Text>
                  {a.plate_number && (
                    <Text style={styles.cardPlate}>{a.plate_number}</Text>
                  )}
                  {a.driver_name && (
                    <Text style={styles.cardDriver}>{a.driver_name}</Text>
                  )}
                  {/* Call the driver — voice contact to guide them to you / coordinate pickup */}
                  {a.driver_phone && !isCompleted && (
                    <TouchableOpacity
                      style={styles.callDriverBtn}
                      onPress={() => Linking.openURL(`tel:${a.driver_phone}`)}
                      activeOpacity={0.85}
                    >
                      <Text style={styles.callDriverText}>📞 Call</Text>
                    </TouchableOpacity>
                  )}
                  {etaMin != null && (
                    <Text style={styles.cardEta}>ETA ~{etaMin} min</Text>
                  )}
                  {loc ? (
                    <Text style={styles.cardLive}>● Live</Text>
                  ) : (
                    <Text style={styles.cardOffline}>○ Awaiting GPS</Text>
                  )}
                  <Text style={[styles.cardStatus, { color }]}>
                    {a.status.replace(/_/g, ' ')}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        </View>
      )}

      {canCancel && (
        <TouchableOpacity
          style={[styles.cancelButton, hasAssignments && { bottom: 140 }]}
          onPress={handleCancel}
          disabled={cancelling}
          activeOpacity={0.8}
        >
          <Text style={styles.cancelButtonText}>
            {cancelling ? 'Cancelling...' : 'Cancel Request'}
          </Text>
        </TouchableOpacity>
      )}
      {isCompleted && (
        <TouchableOpacity
          style={[styles.feedbackButton, hasAssignments && { bottom: 140 }]}
          onPress={() => (navigation as any).navigate('Feedback', { requestId })}
          activeOpacity={0.8}
        >
          <Text style={styles.cancelButtonText}>⭐ Rate Your Experience</Text>
        </TouchableOpacity>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  mapWithList: { flex: 1, marginBottom: 130 },
  statusCard: {
    position: 'absolute',
    top: SIZES.padding * 2,
    left: SIZES.padding,
    right: SIZES.padding,
    backgroundColor: '#fff',
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.borderRadius,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    alignItems: 'center',
    gap: 4,
  },
  statusText: {
    fontSize: 15,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    textAlign: 'center',
  },
  subText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  liveDistance: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginTop: 2,
  },
  listContainer: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: -2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
    paddingVertical: SIZES.padding,
    height: 130,
  },
  scroll: { paddingHorizontal: SIZES.padding },
  ambulanceCard: {
    backgroundColor: '#F9FAFB',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding * 0.75,
    marginRight: SIZES.padding,
    width: 140,
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    marginBottom: 4,
  },
  cardTitle: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  cardPlate: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
  },
  cardDriver: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  callDriverBtn: {
    marginTop: 4,
    backgroundColor: '#1D4ED8',
    borderRadius: 6,
    paddingVertical: 4,
    paddingHorizontal: 10,
    alignSelf: 'flex-start',
  },
  callDriverText: {
    color: '#fff',
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
  cardEta: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginTop: 2,
  },
  cardLive: {
    fontSize: 11,
    color: COLORS.success,
  },
  cardOffline: {
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  cardStatus: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    textTransform: 'capitalize',
    marginTop: 2,
  },
  cancelButton: {
    position: 'absolute',
    bottom: SIZES.padding * 2,
    left: SIZES.padding,
    right: SIZES.padding,
    backgroundColor: COLORS.danger,
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  feedbackButton: {
    position: 'absolute',
    bottom: SIZES.padding * 2,
    left: SIZES.padding,
    right: SIZES.padding,
    backgroundColor: '#F59E0B',
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  cancelButtonText: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
});

export default RequestTrackingScreen;
