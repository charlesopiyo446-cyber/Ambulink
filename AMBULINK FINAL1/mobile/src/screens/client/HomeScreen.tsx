import React, {useState, useEffect, useRef} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  ActivityIndicator,
  Modal,
} from 'react-native';
import {useDispatch} from 'react-redux';
import {useNavigation} from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import NetInfo from '@react-native-community/netinfo';
import {AppDispatch} from '../../redux/store';
import {createEmergencyThunk} from '../../redux/slices/requestsSlice';
import useLocation from '../../hooks/useLocation';
import gpsService from '../../services/gpsService';
import {isValidCoord} from '../../utils/coords';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import SOSButton from '../../components/SOSButton';
import LoadingSpinner from '../../components/LoadingSpinner';
import offlineService from '../../services/offlineService';

const EMERGENCY_TYPES = [
  { value: 'general',   label: 'General',   icon: 'ambulance',        color: '#EF4444' },
  { value: 'accident',  label: 'Accident',  icon: 'car-crash',        color: '#DC2626' },
  { value: 'cardiac',   label: 'Cardiac',   icon: 'heart-pulse',      color: '#E11D48' },
  { value: 'obstetric', label: 'Obstetric', icon: 'baby-carriage',    color: '#7C3AED' },
  { value: 'trauma',    label: 'Trauma',    icon: 'hospital-box',     color: '#D97706' },
  { value: 'other',     label: 'Other',     icon: 'alert-circle',     color: '#6B7280' },
];

const HomeScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigation = useNavigation();
  const {location, loading: locationLoading, error: locationError, requestLocation} = useLocation();
  const [creating, setCreating] = useState(false);
  const [isOnline, setIsOnline] = useState(true);
  const [hasQueuedRequest, setHasQueuedRequest] = useState(false);
  const retryTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const [showSOSModal, setShowSOSModal] = useState(false);
  const [selectedEmergencyType, setSelectedEmergencyType] = useState('general');
  const [ambulancesNeeded, setAmbulancesNeeded] = useState(1);

  useEffect(() => {
    const unsubscribeNetInfo = NetInfo.addEventListener(state => {
      const online = !!(state.isConnected && state.isInternetReachable);
      setIsOnline(online);
      if (online) {
        offlineService.syncQueue().then(result => {
          if (result.success > 0) {
            setHasQueuedRequest(false);
            Alert.alert('Synced', 'Your offline emergency request has been sent successfully.');
          }
        }).catch(() => {});
      }
    });

    // Check initial queue
    offlineService.hasQueuedRequests().then(setHasQueuedRequest);

    // Auto-retry every 30s
    retryTimerRef.current = setInterval(() => {
      offlineService.syncQueue().then(result => {
        if (result.success > 0) {
          setHasQueuedRequest(false);
          Alert.alert('Synced', 'Your offline emergency request has been sent successfully.');
        }
      }).catch(() => {});
    }, 30000);

    return () => {
      unsubscribeNetInfo();
      if (retryTimerRef.current) clearInterval(retryTimerRef.current);
    };
  }, []);

  const handleSOSPress = () => {
    // Show type/count selector before dispatching
    setSelectedEmergencyType('general');
    setAmbulancesNeeded(1);
    setShowSOSModal(true);
  };

  const handleConfirmSOS = async () => {
    setShowSOSModal(false);
    if (!location) {
      Alert.alert(
        'Location Not Ready',
        'Your GPS is still acquiring a fix.\n\n• Tap "Wait" to wait for GPS.\n• Tap "Send Now" to dispatch immediately.',
        [
          {text: 'Wait', style: 'cancel'},
          {text: 'Send Now', style: 'destructive', onPress: () => dispatchEmergency(null)},
        ],
      );
      return;
    }
    await dispatchEmergency(location);
  };

  const dispatchEmergency = async (loc: typeof location) => {
    setCreating(true);
    // Never dispatch to 0,0 (mid-ocean). If we don't have a valid fix yet, make one
    // last attempt to acquire it; if that still fails, abort with a clear message
    // rather than sending the ambulance to the wrong place.
    let useLoc = loc;
    if (!useLoc || !isValidCoord(useLoc.lat, useLoc.lng)) {
      try { useLoc = await gpsService.getCurrentPosition(); } catch {}
    }
    if (!useLoc || !isValidCoord(useLoc.lat, useLoc.lng)) {
      setCreating(false);
      Alert.alert(
        'Location needed',
        'We could not determine your location. Please enable GPS / location permission and try again — an ambulance cannot be sent without knowing where you are.',
      );
      return;
    }
    const payload = {
      scene_lat: useLoc.lat,
      scene_lng: useLoc.lng,
      accuracy_m: useLoc.accuracy,
      emergency_type: selectedEmergencyType,
      ambulances_needed: ambulancesNeeded,
    };

    // Check connectivity — queue offline if no internet
    const netState = await NetInfo.fetch();
    const online = !!(netState.isConnected && netState.isInternetReachable);

    if (!online) {
      try {
        await offlineService.queueRequest(payload);
        setHasQueuedRequest(true);
        Alert.alert(
          'Request Saved',
          'You are offline. Your emergency request has been saved and will be sent automatically when your connection returns.',
        );
      } catch {
        Alert.alert('Error', 'Failed to save request. Please call emergency services directly.');
      } finally {
        setCreating(false);
      }
      return;
    }

    try {
      const result = await dispatch(createEmergencyThunk(payload)).unwrap();
      (navigation as any).navigate('RequestTracking', {requestId: result.requestId});
    } catch (err: any) {
      Alert.alert('Error', err.message || 'Failed to create emergency request. Please call 911 directly.');
    } finally {
      setCreating(false);
    }
  };

  const locationStatusColor = location
    ? COLORS.success
    : locationLoading
    ? COLORS.warning
    : COLORS.danger;

  const locationStatusIcon = location
    ? 'map-marker-check'
    : locationLoading
    ? 'map-marker-alert'
    : 'map-marker-off';

  const locationStatusText = location
    ? 'Location ready'
    : locationLoading
    ? 'Getting location…'
    : locationError || 'Location unavailable';

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.contentContainer}
      showsVerticalScrollIndicator={false}>

      {/* Header */}
      <View style={styles.header}>
        <Text style={styles.appTitle}>AMBULINK</Text>
        <Text style={styles.appSubtitle}>Emergency Medical Services</Text>
      </View>

      {/* Offline / pending queue banners */}
      {!isOnline && (
        <View style={styles.offlineBanner}>
          <Icon name="wifi-off" size={16} color="#fff" />
          <Text style={styles.offlineBannerText}>Offline Mode — Emergency requests will be queued</Text>
        </View>
      )}
      {hasQueuedRequest && isOnline && (
        <View style={[styles.offlineBanner, {backgroundColor: '#F59E0B'}]}>
          <Icon name="clock-outline" size={16} color="#fff" />
          <Text style={styles.offlineBannerText}>Sending queued emergency request...</Text>
        </View>
      )}

      {/* Location Status Pill */}
      <View style={styles.locationPill}>
        {locationLoading ? (
          <ActivityIndicator size={14} color={COLORS.warning} style={styles.locationIcon} />
        ) : (
          <Icon name={locationStatusIcon} size={16} color={locationStatusColor} style={styles.locationIcon} />
        )}
        <Text style={[styles.locationText, {color: locationStatusColor}]} numberOfLines={1}>
          {locationStatusText}
        </Text>
        {!location && !locationLoading && (
          <TouchableOpacity onPress={requestLocation} style={styles.retryBtn}>
            <Text style={styles.retryBtnText}>Retry</Text>
          </TouchableOpacity>
        )}
      </View>

      {/* ─── EMERGENCY SECTION ─── */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Icon name="alert-circle" size={20} color={COLORS.emergency} />
          <Text style={styles.sectionTitle}>EMERGENCY</Text>
        </View>
        <Text style={styles.sectionHint}>Press & hold 2 seconds to dispatch immediately</Text>

        <View style={styles.sosWrapper}>
          <SOSButton onPress={handleSOSPress} disabled={creating} />
        </View>
      </View>

      {/* ─── NON-EMERGENCY SECTION ─── */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Icon name="calendar-clock" size={20} color={COLORS.secondary} />
          <Text style={[styles.sectionTitle, {color: COLORS.secondary}]}>SCHEDULED / NON-EMERGENCY</Text>
        </View>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => (navigation as any).navigate('Booking')}
          activeOpacity={0.85}>
          <View style={[styles.actionIconBox, {backgroundColor: `${COLORS.secondary}18`}]}>
            <Icon name="ambulance" size={28} color={COLORS.secondary} />
          </View>
          <View style={styles.actionCardContent}>
            <Text style={styles.actionCardTitle}>Book Ambulance</Text>
            <Text style={styles.actionCardSub}>Schedule a non-emergency patient transport</Text>
          </View>
          <Icon name="chevron-right" size={22} color={COLORS.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* ─── MY REQUESTS ─── */}
      <View style={styles.section}>
        <View style={styles.sectionHeader}>
          <Icon name="history" size={20} color={COLORS.text} />
          <Text style={[styles.sectionTitle, {color: COLORS.text}]}>MY REQUESTS</Text>
        </View>

        <TouchableOpacity
          style={styles.actionCard}
          onPress={() => (navigation as any).navigate('History')}
          activeOpacity={0.85}>
          <View style={[styles.actionIconBox, {backgroundColor: `${COLORS.primary}18`}]}>
            <Icon name="clipboard-list" size={28} color={COLORS.primary} />
          </View>
          <View style={styles.actionCardContent}>
            <Text style={styles.actionCardTitle}>Request History</Text>
            <Text style={styles.actionCardSub}>View your past and active ambulance requests</Text>
          </View>
          <Icon name="chevron-right" size={22} color={COLORS.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Info card */}
      <View style={styles.infoCard}>
        <Icon name="information-outline" size={20} color={COLORS.secondary} />
        <Text style={styles.infoText}>
          For life-threatening emergencies press the red Get Ambulance button above. For scheduled transport use Book Ambulance.
        </Text>
      </View>

      {creating && <LoadingSpinner fullScreen />}

      {/* SOS Confirmation Modal — select emergency type + ambulance count */}
      <Modal visible={showSOSModal} transparent animationType="slide" onRequestClose={() => setShowSOSModal(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Emergency Details</Text>
            <Text style={styles.modalSubtitle}>Select type and ambulances needed (optional)</Text>

            {/* Emergency type grid */}
            <View style={styles.typeGrid}>
              {EMERGENCY_TYPES.map(t => (
                <TouchableOpacity
                  key={t.value}
                  style={[styles.typeCard, selectedEmergencyType === t.value && {borderColor: t.color, backgroundColor: t.color + '18'}]}
                  onPress={() => setSelectedEmergencyType(t.value)}
                >
                  <Icon name={t.icon} size={24} color={selectedEmergencyType === t.value ? t.color : COLORS.textSecondary} />
                  <Text style={[styles.typeCardLabel, selectedEmergencyType === t.value && {color: t.color, fontWeight: '700'}]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Ambulance count */}
            <View style={styles.countRow}>
              <Text style={styles.countLabel}>Ambulances needed:</Text>
              <View style={styles.countControls}>
                <TouchableOpacity
                  style={styles.countBtn}
                  onPress={() => setAmbulancesNeeded(n => Math.max(1, n - 1))}
                >
                  <Text style={styles.countBtnText}>−</Text>
                </TouchableOpacity>
                <Text style={styles.countValue}>{ambulancesNeeded}</Text>
                <TouchableOpacity
                  style={styles.countBtn}
                  onPress={() => setAmbulancesNeeded(n => Math.min(10, n + 1))}
                >
                  <Text style={styles.countBtnText}>+</Text>
                </TouchableOpacity>
              </View>
            </View>

            {/* Confirm button */}
            <TouchableOpacity style={styles.confirmSOSBtn} onPress={handleConfirmSOS}>
              <Icon name="ambulance" size={20} color="#fff" style={{marginRight: 8}} />
              <Text style={styles.confirmSOSText}>DISPATCH AMBULANCE NOW</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelModalBtn} onPress={() => setShowSOSModal(false)}>
              <Text style={styles.cancelModalText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  contentContainer: {
    paddingBottom: SIZES.padding * 3,
  },
  header: {
    backgroundColor: COLORS.primary,
    paddingTop: SIZES.padding * 2,
    paddingBottom: SIZES.padding * 2.5,
    paddingHorizontal: SIZES.padding * 2,
    alignItems: 'center',
  },
  appTitle: {
    fontSize: 30,
    fontFamily: FONTS.bold,
    color: '#fff',
    letterSpacing: 3,
  },
  appSubtitle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#ffffffcc',
    marginTop: 2,
  },
  locationPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: SIZES.padding * 2,
    marginTop: SIZES.padding,
    paddingHorizontal: SIZES.padding,
    paddingVertical: SIZES.padding * 0.75,
    borderRadius: 20,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  locationIcon: {
    marginRight: 6,
  },
  locationText: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONTS.medium,
  },
  retryBtn: {
    marginLeft: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
    backgroundColor: COLORS.primary,
    borderRadius: 12,
  },
  retryBtnText: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: '#fff',
  },
  section: {
    marginTop: SIZES.padding * 1.5,
    marginHorizontal: SIZES.padding * 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
    gap: 6,
  },
  sectionTitle: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: COLORS.emergency,
    letterSpacing: 1,
  },
  sectionHint: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: SIZES.padding,
  },
  sosWrapper: {
    alignItems: 'center',
    paddingVertical: SIZES.padding * 1.5,
  },
  actionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  actionIconBox: {
    width: 52,
    height: 52,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SIZES.padding,
  },
  actionCardContent: {
    flex: 1,
  },
  actionCardTitle: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 2,
  },
  actionCardSub: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: `${COLORS.secondary}14`,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginTop: SIZES.padding * 2,
    marginHorizontal: SIZES.padding * 2,
    gap: 10,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  offlineBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#EF4444',
    paddingHorizontal: SIZES.padding * 2,
    paddingVertical: 8,
    gap: 8,
  },
  offlineBannerText: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: '#fff',
  },
  // SOS Modal
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: SIZES.padding * 2,
    paddingBottom: SIZES.padding * 3,
  },
  modalTitle: {
    fontSize: FONTS.h2,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    textAlign: 'center',
    marginBottom: 4,
  },
  modalSubtitle: {
    fontSize: FONTS.small,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
  },
  typeGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginBottom: 20,
  },
  typeCard: {
    width: '30%',
    borderWidth: 2,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 10,
    alignItems: 'center',
    backgroundColor: COLORS.white,
  },
  typeCardLabel: {
    fontSize: 11,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginTop: 4,
    textAlign: 'center',
  },
  countRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 20,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    padding: SIZES.padding,
  },
  countLabel: {
    fontSize: FONTS.body,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  countControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  countBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  countBtnText: {
    fontSize: 22,
    fontFamily: FONTS.bold,
    color: '#fff',
    lineHeight: 26,
  },
  countValue: {
    fontSize: 22,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    minWidth: 30,
    textAlign: 'center',
  },
  confirmSOSBtn: {
    backgroundColor: COLORS.danger,
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  confirmSOSText: {
    fontSize: FONTS.body,
    fontFamily: FONTS.bold,
    color: '#fff',
    letterSpacing: 1,
  },
  cancelModalBtn: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  cancelModalText: {
    fontSize: FONTS.body,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
});

export default HomeScreen;
