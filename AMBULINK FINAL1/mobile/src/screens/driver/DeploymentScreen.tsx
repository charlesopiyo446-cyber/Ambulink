import React, {useEffect, useState, useCallback} from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  TextInput,
  Alert,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import {useDispatch, useSelector} from 'react-redux';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {RootState, AppDispatch} from '../../redux/store';
import {
  deployThunk,
  undeployThunk,
  restoreDeploymentThunk,
} from '../../redux/slices/driverSlice';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import apiClient from '../../services/api';

const DeploymentScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const {isDeployed, deployment, deployLoading, error} = useSelector(
    (state: RootState) => state.driver,
  );
  const user = useSelector((state: RootState) => state.auth.user);

  const [ambulances, setAmbulances] = useState<any[]>([]);
  const [fetchingAmbulances, setFetchingAmbulances] = useState(false);
  const [selectedAmbulanceId, setSelectedAmbulanceId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [deployedTimer, setDeployedTimer] = useState('');

  // Live elapsed-time ticker while deployed
  useEffect(() => {
    if (!isDeployed || !deployment?.deployedAt) return;
    const tick = () => {
      const diffMs = Date.now() - new Date(deployment.deployedAt).getTime();
      const h = Math.floor(diffMs / 3600000);
      const m = Math.floor((diffMs % 3600000) / 60000);
      const s = Math.floor((diffMs % 60000) / 1000);
      setDeployedTimer(
        `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`,
      );
    };
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [isDeployed, deployment?.deployedAt]);

  const fetchAmbulances = useCallback(async () => {
    setFetchingAmbulances(true);
    try {
      // Mirror the web driver console (DriverConsolePage) exactly: fetch the tenant's
      // fleet (no status filter — per the doc the deploy list is "a chosen ambulance
      // from the tenant's fleet", not an `offline`-only pool) then apply the SAME
      // deployable filter the web uses before showing the picker.
      const res = await apiClient.get('/ambulances', {params: {limit: 100}});
      const all = res.data.data.ambulances || [];
      const deployable = all.filter(
        (a: any) => a.isActive !== false && a.status !== 'maintenance' && !a.currentDriverId,
      );
      setAmbulances(deployable);
    } catch {
      setAmbulances([]);
    } finally {
      setFetchingAmbulances(false);
    }
  }, []);

  // Restore any existing deployment and load ambulances on mount
  useEffect(() => {
    dispatch(restoreDeploymentThunk());
    if (!isDeployed) fetchAmbulances();
  }, []);

  const handleDeploy = async () => {
    if (!selectedAmbulanceId) {
      Alert.alert('Select Ambulance', 'Please select an ambulance before deploying.');
      return;
    }
    Alert.alert(
      'Confirm Deployment',
      'Your device will be tracked as the ambulance GPS unit every 15 seconds until you undeploy.',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Deploy',
          style: 'default',
          onPress: async () => {
            try {
              await dispatch(
                deployThunk({
                  ambulanceId: selectedAmbulanceId,
                  notes: notes.trim() || undefined,
                }),
              ).unwrap();
            } catch (e: any) {
              Alert.alert('Deployment Failed', e || 'Could not deploy. Try again.');
            }
          },
        },
      ],
    );
  };

  const handleUndeploy = async () => {
    Alert.alert(
      'End Deployment',
      'Stop GPS tracking and mark ambulance offline?',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Undeploy',
          style: 'destructive',
          onPress: async () => {
            try {
              await dispatch(undeployThunk()).unwrap();
              setNotes('');
              setSelectedAmbulanceId(null);
              fetchAmbulances();
            } catch (e: any) {
              Alert.alert('Error', e || 'Could not undeploy. Try again.');
            }
          },
        },
      ],
    );
  };

  // ── Deployed view ─────────────────────────────────────────────────────────
  if (isDeployed && deployment) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.deployedBanner}>
          <View style={styles.deployedIconWrap}>
            <Icon name="satellite-uplink" size={36} color="#fff" />
          </View>
          <Text style={styles.deployedTitle}>Deployed & Tracking</Text>
          <Text style={styles.deployedTimer}>{deployedTimer}</Text>
          <Text style={styles.deployedSubtitle}>GPS sent every 15 seconds</Text>
        </View>

        <View style={styles.infoCard}>
          <InfoRow icon="ambulance" label="Ambulance" value={deployment.plateNumber || `ID ${deployment.ambulanceId}`} />
          {deployment.model ? <InfoRow icon="car-info" label="Model" value={deployment.model} /> : null}
          <InfoRow icon="clock-outline" label="Deployed At" value={new Date(deployment.deployedAt).toLocaleTimeString()} />
          <InfoRow icon="identifier" label="Deployment ID" value={`#${deployment.deploymentId}`} />
        </View>

        <View style={styles.gpsNote}>
          <Icon name="information-outline" size={18} color={COLORS.secondary} />
          <Text style={styles.gpsNoteText}>
            Your device is live-tracking this ambulance. Do not close the app during active trips.
          </Text>
        </View>

        <TouchableOpacity
          style={[styles.btn, styles.btnDanger]}
          onPress={handleUndeploy}
          disabled={deployLoading}>
          {deployLoading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Icon name="stop-circle-outline" size={22} color="#fff" />
              <Text style={styles.btnText}>End Deployment</Text>
            </>
          )}
        </TouchableOpacity>
      </ScrollView>
    );
  }

  // ── Pre-deploy form ────────────────────────────────────────────────────────
  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.headerCard}>
        <Icon name="ambulance" size={40} color={COLORS.primary} />
        <Text style={styles.headerTitle}>Deploy to Ambulance</Text>
        <Text style={styles.headerSub}>
          Select your ambulance and tap Deploy. Your device will send GPS every 15 seconds so the fleet map updates in real time.
        </Text>
      </View>

      <Text style={styles.sectionLabel}>Select Ambulance</Text>
      {fetchingAmbulances ? (
        <ActivityIndicator color={COLORS.primary} style={{marginVertical: 16}} />
      ) : ambulances.length === 0 ? (
        <View style={styles.emptyRow}>
          <Text style={styles.emptyText}>No available ambulances. Contact your admin.</Text>
          <TouchableOpacity onPress={fetchAmbulances} style={styles.refreshBtn}>
            <Icon name="refresh" size={18} color={COLORS.primary} />
            <Text style={styles.refreshText}>Refresh</Text>
          </TouchableOpacity>
        </View>
      ) : (
        ambulances.map(amb => (
          <TouchableOpacity
            key={amb.id}
            style={[
              styles.ambulanceRow,
              selectedAmbulanceId === amb.id && styles.ambulanceRowSelected,
            ]}
            onPress={() => setSelectedAmbulanceId(amb.id)}>
            <Icon
              name="ambulance"
              size={22}
              color={selectedAmbulanceId === amb.id ? COLORS.primary : COLORS.textSecondary}
            />
            <View style={{flex: 1, marginLeft: 12}}>
              <Text style={styles.ambulancePlate}>{amb.plate_number || amb.plateNumber}</Text>
              {amb.model ? <Text style={styles.ambulanceModel}>{amb.model}</Text> : null}
            </View>
            {selectedAmbulanceId === amb.id && (
              <Icon name="check-circle" size={22} color={COLORS.primary} />
            )}
          </TouchableOpacity>
        ))
      )}

      <Text style={styles.sectionLabel}>Notes (optional)</Text>
      <TextInput
        style={styles.input}
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Shift start, fuel level, equipment notes"
        placeholderTextColor={COLORS.textSecondary}
        multiline
        numberOfLines={3}
      />

      {error ? (
        <View style={styles.errorBox}>
          <Icon name="alert-circle-outline" size={18} color={COLORS.danger} />
          <Text style={styles.errorText}>{error}</Text>
        </View>
      ) : null}

      <TouchableOpacity
        style={[styles.btn, styles.btnPrimary, !selectedAmbulanceId && styles.btnDisabled]}
        onPress={handleDeploy}
        disabled={deployLoading || !selectedAmbulanceId}>
        {deployLoading ? (
          <ActivityIndicator color="#fff" />
        ) : (
          <>
            <Icon name="satellite-uplink" size={22} color="#fff" />
            <Text style={styles.btnText}>Deploy</Text>
          </>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
};

const InfoRow: React.FC<{icon: string; label: string; value: string}> = ({icon, label, value}) => (
  <View style={styles.infoRow}>
    <Icon name={icon} size={18} color={COLORS.secondary} style={{width: 24}} />
    <Text style={styles.infoLabel}>{label}</Text>
    <Text style={styles.infoValue}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {flex: 1, backgroundColor: COLORS.background},
  content: {padding: SIZES.padding, paddingBottom: 40},

  // Deployed state
  deployedBanner: {
    backgroundColor: COLORS.success,
    borderRadius: SIZES.borderRadius * 2,
    alignItems: 'center',
    padding: SIZES.padding * 2,
    marginBottom: SIZES.padding,
  },
  deployedIconWrap: {
    backgroundColor: 'rgba(255,255,255,0.2)',
    width: 72,
    height: 72,
    borderRadius: 36,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  deployedTitle: {fontSize: 22, fontFamily: FONTS.bold, color: '#fff'},
  deployedTimer: {fontSize: 38, fontFamily: FONTS.bold, color: '#fff', letterSpacing: 2, marginVertical: 6},
  deployedSubtitle: {fontSize: 14, fontFamily: FONTS.regular, color: 'rgba(255,255,255,0.85)'},

  infoCard: {
    backgroundColor: '#fff',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginBottom: SIZES.padding,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  infoRow: {flexDirection: 'row', alignItems: 'center', paddingVertical: 8, gap: 8},
  infoLabel: {flex: 1, fontSize: 14, fontFamily: FONTS.regular, color: COLORS.textSecondary},
  infoValue: {fontSize: 14, fontFamily: FONTS.bold, color: COLORS.text},

  gpsNote: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: `${COLORS.secondary}15`,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginBottom: SIZES.padding,
  },
  gpsNoteText: {flex: 1, fontSize: 13, fontFamily: FONTS.regular, color: COLORS.text, lineHeight: 18},

  // Pre-deploy form
  headerCard: {
    backgroundColor: '#fff',
    borderRadius: SIZES.borderRadius * 2,
    padding: SIZES.padding * 2,
    alignItems: 'center',
    marginBottom: SIZES.padding * 1.5,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  headerTitle: {fontSize: 20, fontFamily: FONTS.bold, color: COLORS.text, marginTop: 12, marginBottom: 6},
  headerSub: {fontSize: 14, fontFamily: FONTS.regular, color: COLORS.textSecondary, textAlign: 'center', lineHeight: 20},

  sectionLabel: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 4,
  },

  ambulanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginBottom: 8,
    borderWidth: 1.5,
    borderColor: COLORS.border,
  },
  ambulanceRowSelected: {
    borderColor: COLORS.primary,
    backgroundColor: `${COLORS.primary}08`,
  },
  ambulancePlate: {fontSize: 16, fontFamily: FONTS.bold, color: COLORS.text},
  ambulanceModel: {fontSize: 13, fontFamily: FONTS.regular, color: COLORS.textSecondary, marginTop: 2},

  emptyRow: {alignItems: 'center', paddingVertical: 16, gap: 10},
  emptyText: {fontSize: 14, fontFamily: FONTS.regular, color: COLORS.textSecondary},
  refreshBtn: {flexDirection: 'row', alignItems: 'center', gap: 6},
  refreshText: {fontSize: 14, fontFamily: FONTS.bold, color: COLORS.primary},

  input: {
    backgroundColor: '#fff',
    borderRadius: SIZES.borderRadius,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SIZES.padding,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    minHeight: 80,
    textAlignVertical: 'top',
    marginBottom: SIZES.padding,
  },

  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: `${COLORS.danger}12`,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginBottom: SIZES.padding,
  },
  errorText: {flex: 1, fontSize: 14, fontFamily: FONTS.regular, color: COLORS.danger},

  btn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    padding: 16,
    borderRadius: SIZES.borderRadius * 1.5,
    marginTop: 8,
  },
  btnPrimary: {backgroundColor: COLORS.primary},
  btnDanger: {backgroundColor: COLORS.danger},
  btnDisabled: {opacity: 0.45},
  btnText: {fontSize: 17, fontFamily: FONTS.bold, color: '#fff'},
});

export default DeploymentScreen;
