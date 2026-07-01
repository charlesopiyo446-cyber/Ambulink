import React, { useState, useEffect } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Alert, Vibration } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation, RouteProp, useRoute } from '@react-navigation/native';
import MapView from '../../components/MapView';
import ClientMarker from '../../components/ClientMarker';
import AmbulanceMarker from '../../components/AmbulanceMarker';
import CountdownTimer from '../../components/CountdownTimer';
import { AppDispatch, RootState } from '../../redux/store';
import { acceptRequestThunk, declineRequestThunk } from '../../redux/slices/requestsSlice';
import { setActiveAssignment } from '../../redux/slices/driverSlice';
import { COLORS, FONTS, SIZES, GPS_INTERVALS } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import gpsService from '../../services/gpsService';
import { startSiren, stopSiren } from '../../services/soundService';
import { num, isValidCoord } from '../../utils/coords';

type RouteParams = {
  RequestAlert: {
    requestId: number;
    sceneLat: number;
    sceneLng: number;
    distance: number;
    /** Road distance (km) computed by Google Maps Directions API at dispatch time */
    roadDistanceKm?: number | null;
    /** ETA (minutes) computed by Google Maps Directions API at dispatch time */
    etaMinutes?: number | null;
    emergencyType: string;
    notes?: string;
    /** Patient's short (first) name — shown so the driver knows who needs help */
    clientName?: string;
    /** Human-readable scene label (address or "lat, lng") */
    sceneLabel?: string;
    requestType?: 'emergency' | 'non_emergency';
    scheduledTime?: string;
    destinationAddress?: string;
  };
};

const RequestAlertScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'RequestAlert'>>();
  const {
    requestId, sceneLat, sceneLng,
    distance, roadDistanceKm, etaMinutes,
    emergencyType, notes, clientName, sceneLabel,
    requestType, scheduledTime, destinationAddress,
  } = route.params;

  // Driver's own ambulance + live GPS — shown on the mini map as a second marker
  // so the driver sees BOTH the patient and their own position (and the gap
  // between them) before accepting.
  const ambulanceId = useSelector((s: RootState) => s.driver.ambulanceId);
  const [driverPosition, setDriverPosition] = useState<{ lat: number; lng: number } | null>(null);

  useEffect(() => {
    // The driver is already deployed, so GPS is running — grab the current fix
    // and keep it fresh while the 60-second accept window is open.
    gpsService.getCurrentPosition()
      .then(l => setDriverPosition({ lat: l.lat, lng: l.lng }))
      .catch(() => {});
    gpsService.addLocationListener('request-alert', (l) =>
      setDriverPosition({ lat: l.lat, lng: l.lng }),
    );
    return () => gpsService.removeLocationListener('request-alert');
  }, []);

  const isScheduled = requestType === 'non_emergency';
  const [loading, setLoading] = useState(false);

  // Audible + haptic alarm (spec Section 4.12) — loop the ambulance siren AND buzz
  // while the emergency alert is open, so the driver is alerted even if the phone is
  // on a desk some distance away. Both stop on accept / decline / expire / unmount.
  useEffect(() => {
    if (isScheduled) return; // scheduled bookings are not life-critical — no alarm
    const PATTERN = [0, 600, 400, 600, 400]; // wait, buzz, pause, buzz, pause…
    Vibration.vibrate(PATTERN, true /* repeat */);
    startSiren();
    return () => { Vibration.cancel(); stopSiren(); };
  }, [isScheduled]);

  // Pick the best available distance figure for display
  const displayDistanceKm = roadDistanceKm ?? distance;
  const distanceLabel = displayDistanceKm
    ? `${Number(displayDistanceKm).toFixed(1)} km`
    : '—';
  const etaLabel = etaMinutes ? `~${etaMinutes} min` : null;

  const handleAccept = async () => {
    Vibration.cancel(); stopSiren();
    setLoading(true);
    try {
      const result = await dispatch(acceptRequestThunk({ requestId })).unwrap();
      dispatch(setActiveAssignment({
        id: requestId,
        status: 'en_route',
        scene_lat: sceneLat,
        scene_lng: sceneLng,
        emergency_type: emergencyType,
        created_at: new Date().toISOString(),
        client_phone: result?.client_phone,
      }));
      // Per spec Section 4.5: switch GPS to EN_ROUTE (5s). This MUST NOT block (or
      // abort) navigation — the accept already succeeded on the server, and the
      // NavigationScreen starts its own GPS. Previously an `await` here could throw
      // on a device GPS error, skipping navigation and showing a false "failed to
      // accept" while the server had already accepted (leaving the driver stuck on
      // the alert). Fire-and-forget so the map always opens.
      gpsService.startTracking(GPS_INTERVALS.EN_ROUTE, 'trip').catch(() => {});
      (navigation as any).navigate('Navigation', { requestId });
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to accept request');
    } finally {
      setLoading(false);
    }
  };

  const handleDecline = async () => {
    Alert.alert(
      'Decline Request',
      'Are you sure you want to decline this request?',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Decline',
          style: 'destructive',
          onPress: async () => {
            Vibration.cancel(); stopSiren();
            setLoading(true);
            try {
              await dispatch(declineRequestThunk(requestId)).unwrap();
              navigation.goBack();
            } catch (error: any) {
              Alert.alert('Error', error.message || 'Failed to decline request');
            } finally {
              setLoading(false);
            }
          },
        },
      ]
    );
  };

  const handleExpire = () => {
    Vibration.cancel(); stopSiren();
    Alert.alert('Request Expired', 'The acceptance window has expired — the request moved to another unit', [
      { text: 'OK', onPress: () => navigation.goBack() },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Per spec Section 4.6.2: Mini Google Map centred on client scene; client marker shown */}
      <MapView
        initialRegion={{
          latitude: num(sceneLat),
          longitude: num(sceneLng),
          latitudeDelta: 0.05,
          longitudeDelta: 0.05,
        }}
        style={styles.map}
      >
        {/* Patient (client) as a human figure on the exact scene coordinate */}
        <ClientMarker
          latitude={sceneLat}
          longitude={sceneLng}
          title="Patient Location"
        />
        {/* Driver's own ambulance — shows where the driver is relative to the patient */}
        {driverPosition && (
          <AmbulanceMarker
            ambulanceId={ambulanceId ?? 0}
            latitude={driverPosition.lat}
            longitude={driverPosition.lng}
            status="en_route"
          />
        )}
      </MapView>

      <View style={styles.overlay}>
        {!isScheduled && (
          <View style={styles.timerContainer}>
            {/* 60 s = the server's per-driver emergency acceptance window
                (ESCALATION_DELAY_EMERGENCY_MS). After this the dispatch engine
                reassigns the unit, so the popup must not outlive it. */}
            <CountdownTimer durationSeconds={60} onExpire={handleExpire} />
          </View>
        )}
        {isScheduled && (
          <View style={styles.scheduledBanner}>
            <Text style={styles.scheduledLabel}>Scheduled Booking</Text>
          </View>
        )}

        <View style={styles.bottomGroup}>
        <View style={styles.infoCard}>
          {isScheduled ? (
            <>
              <Text style={styles.scheduledType}>Patient Transport</Text>
              {scheduledTime ? (
                <Text style={styles.scheduledTime}>
                  Pickup: {new Date(scheduledTime).toLocaleString()}
                </Text>
              ) : null}
              {destinationAddress ? (
                <Text style={styles.infoRow}>To: {destinationAddress}</Text>
              ) : null}
            </>
          ) : (
            <>
              {/* Emergency type badge */}
              <View style={styles.emergencyBadge}>
                <Text style={styles.emergencyType}>
                  {emergencyType?.toUpperCase() || 'EMERGENCY'}
                </Text>
              </View>

              {/* Per spec Section 4.6.2: road_distance_km label and eta_minutes label */}
              <View style={styles.distanceRow}>
                <View style={styles.metricBox}>
                  <Text style={styles.metricValue}>{distanceLabel}</Text>
                  <Text style={styles.metricLabel}>
                    {roadDistanceKm ? 'Road Distance' : 'Distance'}
                  </Text>
                </View>
                {etaLabel ? (
                  <View style={[styles.metricBox, styles.etaBox]}>
                    <Text style={[styles.metricValue, styles.etaValue]}>{etaLabel}</Text>
                    <Text style={styles.metricLabel}>Est. Travel Time</Text>
                  </View>
                ) : null}
              </View>

              {/* Who needs help + where (spec Section 4.6.2 alert detail) */}
              {clientName ? (
                <Text style={styles.infoRow}>Patient: {clientName}</Text>
              ) : null}
              {sceneLabel ? (
                <Text style={styles.infoRow} numberOfLines={1}>Location: {sceneLabel}</Text>
              ) : null}

              {notes ? (
                <Text style={styles.notes} numberOfLines={2}>{notes}</Text>
              ) : null}
            </>
          )}
        </View>

        <View style={styles.buttonContainer}>
          <TouchableOpacity
            style={[styles.button, styles.acceptButton]}
            onPress={handleAccept}
            disabled={loading}
          >
            <Text style={styles.buttonText}>{isScheduled ? 'Accept Booking' : 'CONFIRM GOING TO SCENE'}</Text>
          </TouchableOpacity>

          {/* A driver CANNOT decline an APPROVED emergency dispatch — there is no
              Decline button for emergencies. If the driver does not confirm within the
              60 s window the system auto-escalates: to the next-nearest unit of the same
              (already-approved) tenant with NO re-approval, or — if the next-nearest is a
              different tenant — it requests a fresh approval from that tenant's admins.
              Scheduled (non-emergency) bookings are manually assigned and keep Decline. */}
          {isScheduled ? (
            <TouchableOpacity
              style={[styles.button, styles.declineButton]}
              onPress={handleDecline}
              disabled={loading}
            >
              <Text style={[styles.buttonText, styles.declineButtonText]}>Decline Booking</Text>
            </TouchableOpacity>
          ) : (
            <Text style={styles.autoEscalateNote}>
              Can't respond? The request auto-transfers to the next nearest ambulance when the timer ends.
            </Text>
          )}
        </View>
        </View>
      </View>

      {loading && <LoadingSpinner fullScreen />}
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  overlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    // Timer pinned to the top, the info+actions grouped at the bottom — leaving the
    // middle of the map (patient + ambulance markers + route) clearly visible.
    justifyContent: 'space-between',
    padding: SIZES.padding,
  },
  timerContainer: {
    alignItems: 'center',
    marginTop: SIZES.padding / 2,
  },
  // Groups the info card + action buttons into one compact bottom sheet so they no
  // longer float over the centre of the map.
  bottomGroup: {
    gap: SIZES.padding,
  },
  scheduledBanner: {
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    paddingVertical: SIZES.padding,
    paddingHorizontal: SIZES.padding * 2,
    alignSelf: 'center',
    marginTop: SIZES.padding * 2,
  },
  scheduledLabel: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: '#fff',
    textAlign: 'center',
  },
  scheduledType: {
    fontSize: 22,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginBottom: SIZES.padding / 2,
    textAlign: 'center',
  },
  scheduledTime: {
    fontSize: 15,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  infoCard: {
    backgroundColor: '#fff',
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    opacity: 0.97,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 4,
  },
  emergencyBadge: {
    backgroundColor: COLORS.emergency,
    borderRadius: 6,
    paddingHorizontal: 16,
    paddingVertical: 5,
    marginBottom: 6,
  },
  emergencyType: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: '#fff',
    letterSpacing: 1,
  },
  distanceRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 24,
    marginVertical: 4,
  },
  metricBox: {
    alignItems: 'center',
    minWidth: 90,
  },
  etaBox: {
    borderLeftWidth: 1,
    borderLeftColor: COLORS.border,
    paddingLeft: 24,
  },
  metricValue: {
    fontSize: 24,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  etaValue: {
    color: COLORS.secondary,
  },
  metricLabel: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  notes: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 8,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  infoRow: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    textAlign: 'center',
    marginTop: 4,
  },
  buttonContainer: {
    gap: SIZES.padding,
  },
  button: {
    height: 56,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  acceptButton: {
    backgroundColor: COLORS.success,
  },
  declineButton: {
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: COLORS.danger,
  },
  buttonText: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: '#fff',
    letterSpacing: 0.5,
  },
  declineButtonText: {
    color: COLORS.danger,
  },
  autoEscalateNote: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: '#fff',
    textAlign: 'center',
    paddingHorizontal: SIZES.padding,
    opacity: 0.9,
  },
});

export default RequestAlertScreen;
