import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, ActivityIndicator, RefreshControl } from 'react-native';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface Driver { id?: number; user_id?: number; full_name: string; phone?: string; is_available?: boolean; ambulance_plate?: string; }
interface Ambulance { id: number; license_plate?: string; plate?: string; vehicle_type?: string; driver_name?: string; }

/**
 * Fleet-manager / admin deploys a CHOSEN driver onto an available ambulance.
 * Mirrors the web managed-deployment flow → POST /deployment/deploy/managed.
 */
const ManagedDeploymentScreen: React.FC = () => {
  const [drivers, setDrivers] = useState<Driver[]>([]);
  const [ambulances, setAmbulances] = useState<Ambulance[]>([]);
  const [loading, setLoading] = useState(true);
  const [driverId, setDriverId] = useState<number | null>(null);
  const [ambulanceId, setAmbulanceId] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  // UC-FM10: deployment history
  const [history, setHistory] = useState<any[]>([]);
  const [showHistory, setShowHistory] = useState(false);

  const load = useCallback(async () => {
    try {
      const [drvRes, ambRes] = await Promise.all([
        apiClient.get('/users', { params: { role: 'driver' } }),
        apiClient.get('/ambulances/available'),
      ]);
      const drvData = drvRes.data?.data;
      setDrivers(drvData?.users || drvData || []);
      const ambData = ambRes.data?.data;
      setAmbulances(ambData?.ambulances || ambData || []);
    } catch {
      Alert.alert('Error', 'Failed to load drivers / ambulances');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const loadHistory = async () => {
    try {
      const res = await apiClient.get('/deployment/history', { params: { limit: 50 } });
      setHistory(res.data?.data?.deployments ?? res.data?.data ?? []);
    } catch { /* ignore */ }
  };

  const did = (d: Driver) => (d.id ?? d.user_id) as number;
  const plateOf = (a: Ambulance) => a.license_plate || a.plate || `Ambulance #${a.id}`;

  const submit = async () => {
    if (!driverId || !ambulanceId) {
      Alert.alert('Incomplete', 'Select both a driver and an ambulance.');
      return;
    }
    setSubmitting(true);
    try {
      await apiClient.post('/deployment/deploy/managed', {
        driverId,
        ambulanceId,
        notes: notes.trim() || undefined,
      });
      Alert.alert('Deployed', 'Driver deployed. They will be notified to start GPS.');
      setDriverId(null); setAmbulanceId(null); setNotes('');
      load();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error?.message || e.response?.data?.message || 'Deployment failed');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: SIZES.padding }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
    >
      <Text style={styles.sectionLabel}>1. Choose driver</Text>
      {drivers.length === 0 ? (
        <Text style={styles.empty}>No drivers found.</Text>
      ) : drivers.map(d => (
        <TouchableOpacity
          key={did(d)}
          style={[styles.option, driverId === did(d) && styles.optionSelected]}
          onPress={() => setDriverId(did(d))}
        >
          <Text style={[styles.optionTitle, driverId === did(d) && styles.optionTitleSel]}>{d.full_name}</Text>
          <Text style={styles.optionMeta}>
            {d.phone || ''}{d.ambulance_plate ? ` • ${d.ambulance_plate}` : ''} • {d.is_available ? 'Online' : 'Offline'}
          </Text>
        </TouchableOpacity>
      ))}

      <Text style={[styles.sectionLabel, { marginTop: SIZES.padding }]}>2. Choose available ambulance</Text>
      {ambulances.length === 0 ? (
        <Text style={styles.empty}>No available ambulances right now.</Text>
      ) : ambulances.map(a => (
        <TouchableOpacity
          key={a.id}
          style={[styles.option, ambulanceId === a.id && styles.optionSelected]}
          onPress={() => setAmbulanceId(a.id)}
        >
          <Text style={[styles.optionTitle, ambulanceId === a.id && styles.optionTitleSel]}>{plateOf(a)}</Text>
          <Text style={styles.optionMeta}>{a.vehicle_type || 'Ambulance'}{a.driver_name ? ` • ${a.driver_name}` : ''}</Text>
        </TouchableOpacity>
      ))}

      <Text style={[styles.sectionLabel, { marginTop: SIZES.padding }]}>3. Notes (optional)</Text>
      <TextInput
        style={styles.notesInput}
        value={notes}
        onChangeText={setNotes}
        placeholder="e.g. Cover the north zone for the next shift"
        multiline
        numberOfLines={2}
        textAlignVertical="top"
      />

      <TouchableOpacity
        style={[styles.submitBtn, (!driverId || !ambulanceId || submitting) && styles.submitDisabled]}
        onPress={submit}
        disabled={!driverId || !ambulanceId || submitting}
      >
        <Text style={styles.submitText}>{submitting ? 'Deploying…' : 'Deploy Driver'}</Text>
      </TouchableOpacity>

      {/* UC-FM10: deployment history */}
      <TouchableOpacity
        style={styles.historyToggle}
        onPress={() => { const next = !showHistory; setShowHistory(next); if (next && history.length === 0) loadHistory(); }}
      >
        <Text style={styles.historyToggleText}>{showHistory ? 'Hide deployment history' : 'Show deployment history'}</Text>
      </TouchableOpacity>
      {showHistory && (history.length === 0 ? (
        <Text style={styles.empty}>No past deployments.</Text>
      ) : history.map((h: any) => (
        <View key={h.id} style={styles.historyRow}>
          <Text style={styles.historyTitle}>{h.driver_name ?? `Driver #${h.driver_id}`} → {h.plate_number ?? '—'}</Text>
          <Text style={styles.optionMeta}>
            {h.deployment_source ?? 'self'} • {h.deployed_at ? new Date(h.deployed_at).toLocaleString() : '—'}
            {h.undeployed_at ? ` → ${new Date(h.undeployed_at).toLocaleString()}` : ' • Active'}
          </Text>
        </View>
      )))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  sectionLabel: { fontSize: 13, fontFamily: FONTS.bold, color: COLORS.text, marginBottom: 8 },
  option: { borderWidth: 1, borderColor: '#ddd', borderRadius: SIZES.borderRadius, padding: SIZES.padding, backgroundColor: COLORS.white, marginBottom: 8 },
  optionSelected: { borderColor: COLORS.primary, backgroundColor: `${COLORS.primary}12` },
  optionTitle: { fontSize: 15, fontFamily: FONTS.medium, color: COLORS.text },
  optionTitleSel: { color: COLORS.primary, fontFamily: FONTS.bold },
  optionMeta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 3 },
  notesInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: SIZES.borderRadius, padding: SIZES.padding, fontSize: 14, color: COLORS.text, minHeight: 56, backgroundColor: COLORS.white },
  submitBtn: { height: 52, backgroundColor: COLORS.success, borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center', marginTop: SIZES.padding * 1.5 },
  submitDisabled: { opacity: 0.5 },
  submitText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 16 },
  empty: { color: COLORS.textSecondary, fontStyle: 'italic', marginBottom: 8 },
  historyToggle: { marginTop: SIZES.padding * 1.5, alignSelf: 'center', paddingVertical: 8 },
  historyToggleText: { color: COLORS.primary, fontFamily: FONTS.medium, fontSize: 14 },
  historyRow: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 8 },
  historyTitle: { fontSize: 14, fontFamily: FONTS.medium, color: COLORS.text },
});

export default ManagedDeploymentScreen;
