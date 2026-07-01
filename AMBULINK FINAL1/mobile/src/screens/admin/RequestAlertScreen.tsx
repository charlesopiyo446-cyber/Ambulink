import React, { useState, useEffect, useRef } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, Modal, Vibration } from 'react-native';
import { useNavigation, RouteProp, useRoute } from '@react-navigation/native';
import MapView from '../../components/MapView';
import ClientMarker from '../../components/ClientMarker';
import AmbulanceMarker from '../../components/AmbulanceMarker';
import { useAcceptRequestMutation, useGetRequestQuery } from '../../redux/api/endpoints';
import firebaseService, { FirebaseAmbulance } from '../../services/firebaseService';
import { mobileWsService } from '../../services/websocketService';
import CountdownTimer from '../../components/CountdownTimer';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import apiClient from '../../services/api';
import { startSiren, stopSiren } from '../../services/soundService';
import approvalQueue from '../../services/approvalQueue';
import { num, isValidCoord } from '../../utils/coords';

type RouteParams = {
  RequestAlert: { requestId: number; requiresApproval?: boolean };
};

const RequestAlertScreen: React.FC = () => {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'RequestAlert'>>();
  const { requestId } = route.params;

  // Change Set A: an emergency admin alert is an APPROVE AMBULANCE RELEASE request.
  const requiresApproval = route.params?.requiresApproval ?? false;
  const { data } = useGetRequestQuery(requestId);
  const [acceptRequest] = useAcceptRequestMutation();
  const [loading, setLoading] = useState(false);
  const [ambulancePos, setAmbulancePos] = useState<FirebaseAmbulance | null>(null);
  const [showDeclineModal, setShowDeclineModal] = useState(false);
  const [declineReason, setDeclineReason] = useState('');
  // After the admin accepts, the screen switches from an "alert" (accept/decline)
  // into a live TRACKING view: the same map keeps following the dispatched
  // ambulance + the client in real time (spec Section 4.5.1). A new incoming
  // emergency still interrupts via the global emergency_admin_alert handler.
  const [accepted, setAccepted] = useState(false);
  const [clientPos, setClientPos] = useState<{ lat: number; lng: number } | null>(null);
  // UC-HA7: patient medical data (admin only; server audit-logs each access)
  const [medical, setMedical] = useState<any>(null);
  const [showMedical, setShowMedical] = useState(false);
  const [medicalLoading, setMedicalLoading] = useState(false);
  const mapRef = useRef<any>(null);
  // Number of OTHER emergencies still awaiting this admin's approval (queue depth − 1).
  const [pendingOthers, setPendingOthers] = useState(0);

  // Keep the "N more pending" indicator live as the approval queue changes.
  useEffect(() => {
    const unsub = approvalQueue.subscribe((items) => {
      setPendingOthers(items.filter((i) => i.requestId !== requestId).length);
    });
    return unsub;
  }, [requestId]);

  // After a decision (approve / decline / expire / sibling-approved), drop this item
  // and jump straight to the NEXT most-urgent pending approval — so one admin can
  // clear the whole queue inside the 60 s window — else leave the screen.
  const advanceOrExit = React.useCallback(() => {
    approvalQueue.remove(requestId);
    const nxt = approvalQueue.next(requestId);
    if (nxt) {
      (navigation as any).replace('RequestAlert', { requestId: nxt.requestId, requiresApproval: nxt.requiresApproval });
    } else {
      navigation.goBack();
    }
  }, [requestId, navigation]);

  const request = data?.data;
  const assignment = request?.assignments?.[0];
  // EMERGENCIES are auto-dispatched to the nearest deployed unit — the admin only
  // APPROVES or DECLINES the ambulance release; there is NO manual driver assignment.
  // Manual "Assign Driver" stays available only for non-emergency requests.
  const isEmergency = requiresApproval || request?.request_type === 'emergency';

  // Audible/haptic alarm (spec Section 4.12) — buzz in a repeating pattern while the
  // alert is open so the admin is alerted even if the phone is some distance away.
  // Stops once the request is accepted (tracking mode is silent).
  // When a NEW emergency reuses this screen (React Navigation updates params on the
  // already-mounted RequestAlert), component state would otherwise persist — leaving
  // it stuck in "accepted/tracking" mode with no siren and no Accept/Decline. Reset
  // per requestId so every new alert shows the fresh alert UI.
  useEffect(() => {
    setAccepted(false);
    setClientPos(null);
    setAmbulancePos(null);
    setShowDeclineModal(false);
  }, [requestId]);

  useEffect(() => {
    if (accepted) { Vibration.cancel(); stopSiren(); return; }
    const PATTERN = [0, 600, 400, 600, 400];
    Vibration.vibrate(PATTERN, true /* repeat */);
    startSiren();
    return () => { Vibration.cancel(); stopSiren(); };
  }, [accepted, requestId]);

  // Live client position (spec 4.5.1) — the backend pushes 'client_moved' to the
  // tenant; follow this request's client so the admin sees them on the map.
  useEffect(() => {
    const clientId = request?.client_id;
    if (!clientId) return;
    const handler = (d: any) => {
      if (Number(d.clientId ?? d.client_id) !== Number(clientId)) return;
      setClientPos({ lat: d.lat, lng: d.lng });
    };
    mobileWsService.on('client_moved', handler);
    return () => mobileWsService.off('client_moved', handler);
  }, [request?.client_id]);

  // Change Set A: another admin approved (or the request was cancelled) → close this
  // popup. The Lead Admin (who approved) is already in tracking mode (accepted) and
  // is left untouched.
  useEffect(() => {
    const onClosed = (d: any) => {
      // Always drop the closed request from the queue, even if it isn't the one
      // currently on screen, so the depth indicator and "next" stay correct.
      if (d?.requestId != null) approvalQueue.remove(Number(d.requestId));
      if (Number(d?.requestId) !== Number(requestId) || accepted) return;
      Vibration.cancel(); stopSiren();
      // Another admin handled THIS one — advance to the next pending approval (or exit).
      advanceOrExit();
    };
    mobileWsService.on('approval_closed', onClosed);
    return () => mobileWsService.off('approval_closed', onClosed);
  }, [requestId, accepted, navigation, advanceOrExit]);
  // The dispatched unit lives on the assignment (modern multi-unit model);
  // only fall back to a legacy request.ambulance_id if one is present.
  const ambId: number | undefined = assignment?.ambulance_id ?? request?.ambulance_id;

  // PRIMARY transport (spec §4.6): live ambulance position via WebSocket
  // ambulance_moved (the backend pushes it to this admin's tenant). Keeps the
  // marker at the unit's true real-time position even when Firebase is unset.
  useEffect(() => {
    if (!ambId) return;
    const handler = (d: any) => {
      const id = Number(d.ambulanceId ?? d.ambulance_id);
      if (id !== ambId) return;
      setAmbulancePos(prev => ({
        ...(prev || {}),
        ambulance_id: id,
        lat: d.lat,
        lng: d.lng,
        heading: d.heading ?? prev?.heading ?? 0,
        speed: d.speed_kmh ?? d.speed ?? 0,
        status: d.status ?? prev?.status ?? 'en_route',
        updated_at: d.ts ? d.ts * 1000 : Date.now(),
      } as FirebaseAmbulance));
    };
    mobileWsService.on('ambulance_moved', handler);
    return () => mobileWsService.off('ambulance_moved', handler);
  }, [ambId]);

  // Seed the marker immediately from Redis (REST) so the ambulance appears
  // straight away instead of only after the next live ping.
  useEffect(() => {
    if (!ambId) return;
    apiClient.get('/location/fleet').then(res => {
      const found = (res.data?.data ?? []).find(
        (a: any) => Number(a.ambulanceId ?? a.ambulance_id) === ambId,
      );
      if (found) {
        setAmbulancePos(prev => ({
          ...(prev || {}),
          ambulance_id: ambId,
          lat: found.lat,
          lng: found.lng,
          heading: found.heading ?? 0,
          speed: found.speed_kmh ?? 0,
          status: found.status ?? 'en_route',
          updated_at: found.ts ? found.ts * 1000 : Date.now(),
        } as FirebaseAmbulance));
      }
    }).catch(() => {});
  }, [ambId]);

  // FALLBACK transport: Firebase RTDB mirror (only where configured).
  useEffect(() => {
    if (!ambId) return;
    firebaseService.subscribeToAmbulance(ambId, (d) => {
      if (d) setAmbulancePos(prev => ({ ...(prev || {}), ...d }));
    });
    return () => firebaseService.unsubscribeFromAmbulance(ambId);
  }, [ambId]);

  // Keep BOTH the patient (scene/live client) and the dispatched ambulance framed
  // on the map in real time as the ambulance moves.
  useEffect(() => {
    if (!mapRef.current) return;
    const pts: { latitude: number; longitude: number }[] = [];
    const cLat = clientPos ? clientPos.lat : request?.scene_lat;
    const cLng = clientPos ? clientPos.lng : request?.scene_lng;
    if (isValidCoord(cLat, cLng)) pts.push({ latitude: num(cLat), longitude: num(cLng) });
    if (ambulancePos && isValidCoord(ambulancePos.lat, ambulancePos.lng)) {
      pts.push({ latitude: num(ambulancePos.lat), longitude: num(ambulancePos.lng) });
    }
    if (pts.length >= 2) {
      mapRef.current.fitToCoordinates(pts, {
        edgePadding: { top: 120, right: 80, bottom: 240, left: 80 },
        animated: true,
      });
    }
  }, [ambulancePos, clientPos, request?.scene_lat, request?.scene_lng]);

  const openMedical = async () => {
    setShowMedical(true);
    if (medical) return;
    setMedicalLoading(true);
    try {
      const res = await apiClient.get(`/requests/${requestId}/client-medical`);
      setMedical(res.data?.data ?? null);
    } catch (err: any) {
      Alert.alert('Medical data unavailable', err?.response?.data?.error?.message || 'Could not load patient medical data');
      setShowMedical(false);
    } finally {
      setMedicalLoading(false);
    }
  };

  const handleAccept = async () => {
    Vibration.cancel(); stopSiren();
    setLoading(true);
    try {
      await acceptRequest({ requestId }).unwrap();
      approvalQueue.remove(requestId);
      // If more emergencies are waiting on this admin, jump to the next one so the
      // queue is cleared within the window. Otherwise switch into live tracking mode.
      if (approvalQueue.next(requestId)) {
        advanceOrExit();
      } else {
        setAccepted(true);
      }
    } catch (error: any) {
      const code = error?.data?.error?.code || error?.code;
      const status = error?.status ?? error?.originalStatus;
      const msg = error?.data?.error?.message || error?.message;
      // First-wins: another admin already approved this incident.
      if (code === 'ALREADY_APPROVED' || /already approved/i.test(msg || '')) {
        Alert.alert('Already Handled', 'Incident already approved by another admin.');
        approvalQueue.remove(requestId);
        advanceOrExit();
        return;
      }
      // No longer approvable — escalated to another unit / cancelled / already filled.
      // Drop it and move on instead of leaving the admin stuck failing to approve.
      if (status === 404) {
        Alert.alert('No Longer Pending', 'This emergency already escalated or was handled — moving on.');
        approvalQueue.remove(requestId);
        advanceOrExit();
        return;
      }
      Alert.alert('Error', msg || 'Failed to accept request');
    } finally {
      setLoading(false);
    }
  };

  const handleAssign = () => {
    Vibration.cancel(); stopSiren();
    (navigation as any).navigate('AssignDriver', { requestId });
  };

  const handleDeclineConfirm = async () => {
    Vibration.cancel(); stopSiren();
    setLoading(true);
    try {
      await apiClient.patch(`/requests/${requestId}/decline`, {
        reason: declineReason.trim() || undefined,
      });
      setShowDeclineModal(false);
      advanceOrExit();
    } catch (error: any) {
      const status = error?.status ?? error?.response?.status;
      if (status === 404) { Alert.alert('No Longer Pending', 'This emergency already escalated or was handled — moving on.'); approvalQueue.remove(requestId); advanceOrExit(); return; }
      Alert.alert('Error', error?.data?.error?.message || error?.response?.data?.error?.message || error?.message || 'Failed to decline request');
    } finally {
      setLoading(false);
    }
  };

  const sceneLat = num(request?.scene_lat, NaN);
  const sceneLng = num(request?.scene_lng, NaN);
  const hasScene = isValidCoord(request?.scene_lat, request?.scene_lng);

  return (
    <View style={styles.container}>
      {/* Map showing scene location and assigned ambulance */}
      {hasScene ? (
        <MapView
          ref={mapRef}
          style={styles.map}
          initialRegion={{
            latitude: sceneLat,
            longitude: sceneLng,
            latitudeDelta: 0.05,
            longitudeDelta: 0.05,
          }}
        >
          <ClientMarker
            latitude={clientPos ? clientPos.lat : sceneLat}
            longitude={clientPos ? clientPos.lng : sceneLng}
            title={clientPos ? 'Client (live)' : 'Emergency Scene'}
          />
          {ambulancePos && (
            <AmbulanceMarker
              ambulanceId={ambulancePos.ambulance_id}
              latitude={ambulancePos.lat}
              longitude={ambulancePos.lng}
              heading={ambulancePos.heading}
              status={ambulancePos.status}
              plateNumber={assignment?.plate_number}
            />
          )}
        </MapView>
      ) : (
        <View style={[styles.map, styles.mapPlaceholder]}>
          <Text style={styles.mapPlaceholderText}>Loading map…</Text>
        </View>
      )}

      {/* Info overlay */}
      <View style={styles.overlay}>
        {accepted ? (
          <View style={styles.trackingBanner}>
            <Text style={styles.trackingBannerText}>● DISPATCHED — tracking live</Text>
          </View>
        ) : (
          <View style={styles.timerContainer}>
            {/* 60 s = the server's emergency admin-approval window
                (ADMIN_ACK_DELAY_EMERGENCY_MS). After this the pending_approval
                assignment is escalated, so the popup must not outlive it. */}
            <CountdownTimer durationSeconds={60} onExpire={advanceOrExit} />
            {pendingOthers > 0 && (
              <View style={styles.queueBadge}>
                <Text style={styles.queueBadgeText}>
                  +{pendingOthers} more emergenc{pendingOthers === 1 ? 'y' : 'ies'} awaiting approval — handle this, next loads automatically
                </Text>
              </View>
            )}
          </View>
        )}

        <View style={styles.bottomGroup}>
        {request && (
          <View style={styles.infoCard}>
            <Text style={styles.emergencyType}>{request.emergency_type}</Text>
            {(() => {
              // Prefer the Google road distance (accurate, matches what the driver
              // sees); fall back to straight-line haversine only if road is absent.
              const roadKm = assignment?.road_dist_km;
              const dist = roadKm ?? assignment?.haversine_dist_km ?? request.distance_km;
              return dist != null
                ? <Text style={styles.distance}>{Number(dist).toFixed(1)} km {roadKm != null ? 'by road' : 'away'}</Text>
                : null;
            })()}
            {/* ETA to the scene — the admin's APPROVE decision is about how fast help
                reaches the patient, so show time-to-scene alongside distance. */}
            {assignment?.road_duration_s ? (
              <Text style={styles.eta}>ETA ~{Math.round(Number(assignment.road_duration_s) / 60)} min to scene</Text>
            ) : null}

            {/* Who needs help, where, and which unit is being dispatched
                (spec Section 4.6.2 alert detail) */}
            {request.client_name ? (
              <Text style={styles.detailRow}>
                Patient: {String(request.client_name).split(' ')[0]}
              </Text>
            ) : null}
            {(isValidCoord(request.scene_lat, request.scene_lng)) ? (
              <Text style={styles.detailRow} numberOfLines={1}>
                Location: {num(request.scene_lat).toFixed(4)}, {num(request.scene_lng).toFixed(4)}
              </Text>
            ) : null}
            {assignment?.plate_number ? (
              <Text style={styles.detailRow}>
                Ambulance: {assignment.plate_number}
                {assignment.model ? ` · ${assignment.model}` : ''}
              </Text>
            ) : null}
            {request.notes ? (
              <Text style={styles.notesRow} numberOfLines={2}>{request.notes}</Text>
            ) : null}

            {request.ambulances_needed > 1 && (
              <Text style={styles.multiUnit}>
                {request.slots_filled}/{request.ambulances_needed} units filled
              </Text>
            )}

            {/* UC-HA7: reveal patient medical profile (audit-logged) */}
            <TouchableOpacity style={styles.medicalBtn} onPress={openMedical}>
              <Text style={styles.medicalBtnText}>🩺 View Patient Medical</Text>
            </TouchableOpacity>
          </View>
        )}

        {accepted ? (
          <View style={styles.buttonContainer}>
            <TouchableOpacity style={styles.assignButton} onPress={() => navigation.goBack()}>
              <Text style={styles.buttonText}>Back to Queue</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <View style={styles.buttonContainer}>
            <TouchableOpacity style={styles.acceptButton} onPress={handleAccept} disabled={loading}>
              <Text style={styles.buttonText}>{requiresApproval ? 'Approve Release' : 'Accept'}</Text>
            </TouchableOpacity>
            {/* Manual assignment only for NON-emergency; emergencies auto-dispatch. */}
            {!isEmergency && (
              <TouchableOpacity style={styles.assignButton} onPress={handleAssign} disabled={loading}>
                <Text style={styles.buttonText}>Assign Driver</Text>
              </TouchableOpacity>
            )}
            <TouchableOpacity style={styles.declineButton} onPress={() => setShowDeclineModal(true)} disabled={loading}>
              <Text style={styles.buttonText}>Decline</Text>
            </TouchableOpacity>
          </View>
        )}
        </View>
      </View>

      {/* Decline modal */}
      <Modal visible={showDeclineModal} transparent animationType="slide" onRequestClose={() => setShowDeclineModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Decline Request</Text>
            <Text style={styles.modalSubtitle}>Reason for declining (optional)</Text>
            <TextInput
              style={styles.reasonInput}
              value={declineReason}
              onChangeText={setDeclineReason}
              placeholder="e.g. No available units at this time..."
              multiline
              numberOfLines={3}
              textAlignVertical="top"
            />
            <TouchableOpacity style={styles.declineConfirmBtn} onPress={handleDeclineConfirm} disabled={loading}>
              <Text style={styles.buttonText}>{loading ? 'Declining...' : 'Confirm Decline'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelModalBtn} onPress={() => setShowDeclineModal(false)}>
              <Text style={styles.cancelModalText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* UC-HA7: patient medical data modal */}
      <Modal visible={showMedical} transparent animationType="slide" onRequestClose={() => setShowMedical(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Patient Medical Data</Text>
            {medicalLoading ? (
              <Text style={styles.medRow}>Loading…</Text>
            ) : medical ? (
              <>
                <Text style={styles.medRow}>Name: {medical.fullName || 'N/A'}</Text>
                <Text style={styles.medRow}>Phone: {medical.phone || 'N/A'}</Text>
                <Text style={styles.medRow}>Age: {medical.age ?? 'N/A'}   Sex: {medical.sex || 'N/A'}</Text>
                <Text style={styles.medRow}>Blood Group: {medical.bloodGroup || 'Unknown'}</Text>
                <Text style={styles.medRow}>Allergies: {medical.allergies || 'None recorded'}</Text>
                <Text style={styles.medRow}>Chronic: {medical.chronicConditions || 'None recorded'}</Text>
                <Text style={styles.medRow}>Emergency Contact: {medical.emergencyContactName || 'N/A'} {medical.emergencyContactPhone ? `(${medical.emergencyContactPhone})` : ''}</Text>
              </>
            ) : (
              <Text style={styles.medRow}>No data</Text>
            )}
            <TouchableOpacity style={[styles.assignButton, { marginTop: 12 }]} onPress={() => setShowMedical(false)}>
              <Text style={styles.buttonText}>Close</Text>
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
  mapPlaceholder: {
    backgroundColor: '#f3f4f6',
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapPlaceholderText: {
    color: COLORS.textSecondary,
    fontSize: 14,
    fontFamily: FONTS.regular,
  },
  overlay: {
    position: 'absolute',
    top: 0, left: 0, right: 0, bottom: 0,
    // Timer/queue at top, info+actions grouped at the bottom → the centre of the map
    // (client + ambulance markers) stays clear.
    justifyContent: 'space-between',
    padding: SIZES.padding,
    pointerEvents: 'box-none',
  },
  timerContainer: { alignItems: 'center', marginTop: SIZES.padding / 2 },
  bottomGroup: { gap: SIZES.padding },
  queueBadge: {
    marginTop: SIZES.padding,
    backgroundColor: '#111827',
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    paddingVertical: 6,
    maxWidth: '92%',
  },
  queueBadgeText: {
    color: '#FBBF24',
    fontFamily: FONTS.bold,
    fontSize: 12,
    textAlign: 'center',
  },
  trackingBanner: {
    alignSelf: 'center',
    marginTop: SIZES.padding * 2,
    backgroundColor: COLORS.success,
    paddingHorizontal: SIZES.padding * 2,
    paddingVertical: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    elevation: 4,
  },
  trackingBannerText: {
    color: '#fff',
    fontFamily: FONTS.bold,
    fontSize: 15,
  },
  infoCard: {
    backgroundColor: '#fff',
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    opacity: 0.97,
    elevation: 4,
  },
  emergencyType: {
    fontSize: 22,
    fontFamily: FONTS.bold,
    color: COLORS.emergency,
    textTransform: 'capitalize',
  },
  distance: {
    fontSize: 18,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: SIZES.padding / 2,
  },
  eta: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: COLORS.secondary,
    marginTop: 2,
  },
  detailRow: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginTop: 4,
    textAlign: 'center',
  },
  notesRow: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 6,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  medicalBtn: {
    marginTop: 10,
    alignSelf: 'center',
    backgroundColor: '#EEF2FF',
    borderRadius: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#C7D2FE',
  },
  medicalBtnText: { color: '#4338CA', fontFamily: FONTS.medium, fontSize: 13 },
  medRow: { fontSize: 14, fontFamily: FONTS.regular, color: COLORS.text, marginBottom: 6 },
  multiUnit: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.primary,
    marginTop: 4,
  },
  buttonContainer: { gap: SIZES.padding },
  acceptButton: {
    height: 56,
    backgroundColor: COLORS.success,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  assignButton: {
    height: 56,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 4,
  },
  declineButton: {
    height: 48,
    backgroundColor: COLORS.danger,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 2,
    opacity: 0.9,
  },
  buttonText: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  // Decline modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: SIZES.padding * 2,
    paddingBottom: SIZES.padding * 3,
  },
  modalTitle: {
    fontSize: 20,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: SIZES.padding,
  },
  reasonInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    minHeight: 80,
    backgroundColor: '#fafafa',
    marginBottom: SIZES.padding,
  },
  declineConfirmBtn: {
    height: 50,
    backgroundColor: COLORS.danger,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  cancelModalBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  cancelModalText: {
    fontSize: 15,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
  },
});

export default RequestAlertScreen;
