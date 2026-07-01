import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Alert, ActivityIndicator, RefreshControl, TouchableOpacity, Modal, TextInput } from 'react-native';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface CoordRequest {
  id: number; request_type: string; emergency_type?: string;
  ambulances_needed: number; slots_filled: number; slots_remaining: number;
  scene_address?: string; client_name?: string; status: string; created_at: string;
}

interface AvailableAmbulance {
  id: number; license_plate?: string; plate?: string; vehicle_type?: string;
  driver_name?: string; status?: string;
}

const CoordinationScreen: React.FC = () => {
  const [requests, setRequests] = useState<CoordRequest[]>([]);
  const [ambulances, setAmbulances] = useState<AvailableAmbulance[]>([]);
  const [loading, setLoading] = useState(true);

  // Force-dispatch modal state
  const [dispatchFor, setDispatchFor] = useState<number | null>(null);
  const [selectedAmb, setSelectedAmb] = useState<number | null>(null);
  const [notes, setNotes] = useState('');
  const [dispatching, setDispatching] = useState(false);

  const load = useCallback(async () => {
    try {
      const [reqRes, ambRes] = await Promise.all([
        apiClient.get('/requests/coordination/pending'),
        apiClient.get('/ambulances/available'),
      ]);
      setRequests(reqRes.data?.data?.requests || []);
      const ambData = ambRes.data?.data;
      setAmbulances(ambData?.ambulances || ambData || []);
    } catch {
      Alert.alert('Error', 'Failed to load coordination panel');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const openDispatch = (requestId: number) => {
    setDispatchFor(requestId);
    setSelectedAmb(null);
    setNotes('');
  };

  const confirmDispatch = async () => {
    if (!dispatchFor || !selectedAmb) {
      Alert.alert('Select an ambulance', 'Please choose an available ambulance to dispatch.');
      return;
    }
    setDispatching(true);
    try {
      await apiClient.post(`/requests/${dispatchFor}/force-dispatch`, {
        ambulanceId: selectedAmb,
        notes: notes.trim() || undefined,
      });
      setDispatchFor(null);
      Alert.alert('Dispatched', 'Ambulance dispatched successfully.');
      load();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error?.message || e.response?.data?.message || 'Dispatch failed');
    } finally {
      setDispatching(false);
    }
  };

  const plateOf = (a: AvailableAmbulance) => a.license_plate || a.plate || `Ambulance #${a.id}`;

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  return (
    <>
      <FlatList
        style={styles.container}
        data={requests}
        keyExtractor={r => String(r.id)}
        contentContainerStyle={{ padding: SIZES.padding }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
        ListHeaderComponent={<Text style={styles.header}>Requests still needing ambulances</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.row}>
              <Text style={styles.title}>Request #{item.id}</Text>
              <View style={styles.slotsBadge}>
                <Text style={styles.slotsText}>{item.slots_filled}/{item.ambulances_needed} filled</Text>
              </View>
            </View>
            <Text style={styles.meta}>
              {item.request_type === 'emergency' ? (item.emergency_type || 'Emergency') : 'Non-emergency'} • {item.client_name || 'Client'}
            </Text>
            {!!item.scene_address && <Text style={styles.meta}>📍 {item.scene_address}</Text>}
            <View style={styles.progressBar}>
              <View style={[styles.progressFill, { width: `${Math.min(100, (item.slots_filled / item.ambulances_needed) * 100)}%` }]} />
            </View>
            <Text style={styles.remaining}>{item.slots_remaining} more ambulance{item.slots_remaining !== 1 ? 's' : ''} needed</Text>
            <TouchableOpacity style={styles.dispatchBtn} onPress={() => openDispatch(item.id)} activeOpacity={0.85}>
              <Text style={styles.dispatchBtnText}>Force Dispatch</Text>
            </TouchableOpacity>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>All requests are fully assigned. 🎉</Text>}
      />

      {/* Force-dispatch modal */}
      <Modal visible={dispatchFor !== null} transparent animationType="slide" onRequestClose={() => setDispatchFor(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Force Dispatch — Request #{dispatchFor}</Text>
            <Text style={styles.modalSubtitle}>Select an available ambulance</Text>
            {ambulances.length === 0 ? (
              <Text style={styles.noAmb}>No available ambulances right now.</Text>
            ) : (
              <View style={styles.ambList}>
                {ambulances.map(a => (
                  <TouchableOpacity
                    key={a.id}
                    style={[styles.ambOption, selectedAmb === a.id && styles.ambOptionSelected]}
                    onPress={() => setSelectedAmb(a.id)}
                  >
                    <Text style={[styles.ambPlate, selectedAmb === a.id && styles.ambPlateSelected]}>{plateOf(a)}</Text>
                    {!!a.driver_name && <Text style={styles.ambDriver}>{a.driver_name}</Text>}
                  </TouchableOpacity>
                ))}
              </View>
            )}
            <TextInput
              style={styles.notesInput}
              value={notes}
              onChangeText={setNotes}
              placeholder="Dispatch notes (optional)"
              multiline
              numberOfLines={2}
              textAlignVertical="top"
            />
            <TouchableOpacity
              style={[styles.confirmBtn, (!selectedAmb || dispatching) && styles.confirmBtnDisabled]}
              onPress={confirmDispatch}
              disabled={!selectedAmb || dispatching}
            >
              <Text style={styles.confirmBtnText}>{dispatching ? 'Dispatching…' : 'Confirm Dispatch'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setDispatchFor(null)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { fontSize: 13, color: COLORS.textSecondary, marginBottom: 10, fontFamily: FONTS.medium },
  card: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 10, elevation: 1, borderLeftWidth: 4, borderLeftColor: COLORS.warning },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 15, fontFamily: FONTS.bold, color: COLORS.text },
  slotsBadge: { backgroundColor: '#FEF3C7', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  slotsText: { fontSize: 11, color: '#92400E', fontFamily: FONTS.medium },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  progressBar: { height: 6, backgroundColor: '#E5E7EB', borderRadius: 3, marginTop: 10, overflow: 'hidden' },
  progressFill: { height: 6, backgroundColor: COLORS.success },
  remaining: { fontSize: 12, color: COLORS.danger, marginTop: 6, fontFamily: FONTS.medium },
  empty: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
  dispatchBtn: { marginTop: 10, height: 40, backgroundColor: COLORS.primary, borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center' },
  dispatchBtnText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 14 },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: SIZES.padding * 2, paddingBottom: SIZES.padding * 3, maxHeight: '85%' },
  modalTitle: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text, textAlign: 'center', marginBottom: 4 },
  modalSubtitle: { fontSize: 13, color: COLORS.textSecondary, textAlign: 'center', marginBottom: SIZES.padding, fontFamily: FONTS.regular },
  noAmb: { textAlign: 'center', color: COLORS.danger, marginVertical: SIZES.padding, fontFamily: FONTS.medium },
  ambList: { gap: 8, marginBottom: SIZES.padding },
  ambOption: { borderWidth: 1, borderColor: '#ddd', borderRadius: SIZES.borderRadius, padding: SIZES.padding, backgroundColor: '#fafafa' },
  ambOptionSelected: { borderColor: COLORS.primary, backgroundColor: `${COLORS.primary}12` },
  ambPlate: { fontSize: 14, fontFamily: FONTS.medium, color: COLORS.text },
  ambPlateSelected: { color: COLORS.primary, fontFamily: FONTS.bold },
  ambDriver: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  notesInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: SIZES.borderRadius, padding: SIZES.padding, fontSize: 14, color: COLORS.text, minHeight: 56, backgroundColor: '#fafafa', marginBottom: SIZES.padding },
  confirmBtn: { height: 50, backgroundColor: COLORS.success, borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center', marginBottom: SIZES.padding },
  confirmBtnDisabled: { opacity: 0.5 },
  confirmBtnText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 16 },
  cancelBtn: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { fontSize: 15, fontFamily: FONTS.medium, color: COLORS.textSecondary },
});

export default CoordinationScreen;
