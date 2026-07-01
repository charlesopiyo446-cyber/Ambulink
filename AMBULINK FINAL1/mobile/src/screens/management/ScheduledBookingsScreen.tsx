import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, ActivityIndicator, RefreshControl, Modal, TextInput } from 'react-native';
import { useSelector } from 'react-redux';
import apiClient from '../../services/api';
import { RootState } from '../../redux/store';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

type Tab = 'pending' | 'accepted' | 'completed';
const TABS: { key: Tab; label: string; status: string }[] = [
  { key: 'pending', label: 'Pending', status: 'pending' },
  { key: 'accepted', label: 'Accepted', status: 'accepted' },
  { key: 'completed', label: 'Completed', status: 'completed' },
];

interface Booking {
  id: number; client_name?: string; scene_address?: string; destination_address?: string;
  scheduled_time?: string; created_at: string; status: string; ambulances_needed?: number;
  payment_method?: string; payment_status?: string; payment_hold_id?: string; agreed_amount_ugx?: number;
}

const ScheduledBookingsScreen: React.FC = () => {
  const role = useSelector((s: RootState) => s.auth.user?.role);
  const canReleasePayment = role === 'hospital_admin' || role === 'hospital_sysadmin';
  const [tab, setTab] = useState<Tab>('pending');
  const [bookings, setBookings] = useState<Booking[]>([]);
  const [loading, setLoading] = useState(true);
  const [rejectFor, setRejectFor] = useState<number | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [busy, setBusy] = useState(false);
  // Assign flow (manual pick of a roadworthy unit — no nearest-search)
  const [assignFor, setAssignFor] = useState<number | null>(null);
  const [assignable, setAssignable] = useState<any[]>([]);
  const [chosenAmb, setChosenAmb] = useState<number | null>(null);
  const [agreedAmount, setAgreedAmount] = useState('');
  const [assignDistance, setAssignDistance] = useState<number | null>(null);

  const load = useCallback(async (status: string) => {
    setLoading(true);
    try {
      const res = await apiClient.get('/requests', { params: { request_type: 'non_emergency', status, limit: 50 } });
      const data = res.data?.data;
      setBookings(data?.requests || data || []);
    } catch {
      Alert.alert('Error', 'Failed to load scheduled bookings');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = TABS.find(x => x.key === tab)!;
    load(t.status);
  }, [tab, load]);

  const refresh = () => load(TABS.find(x => x.key === tab)!.status);

  const openAssign = async (id: number) => {
    setAssignFor(id); setChosenAmb(null); setAgreedAmount(''); setAssignable([]); setAssignDistance(null);
    try {
      const res = await apiClient.get(`/requests/${id}/assignable-ambulances`);
      setAssignable(res.data?.data?.ambulances || []);
      setAssignDistance(res.data?.data?.distanceKm ?? null);
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error?.message || 'Failed to load ambulances');
    }
  };

  const doAssign = async () => {
    if (!assignFor || !chosenAmb) return;
    setBusy(true);
    try {
      await apiClient.post(`/requests/${assignFor}/assign-booking`, {
        ambulanceId: chosenAmb,
        agreedAmountUgx: agreedAmount.trim() ? Number(agreedAmount) : undefined,
      });
      setAssignFor(null);
      Alert.alert('Assigned', 'Ambulance assigned to the booking.');
      refresh();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error?.message || 'Failed to assign');
    } finally { setBusy(false); }
  };

  const confirmReject = async () => {
    if (!rejectFor) return;
    setBusy(true);
    try {
      await apiClient.patch(`/requests/${rejectFor}/decline`, { reason: rejectReason.trim() || undefined });
      setRejectFor(null); setRejectReason('');
      Alert.alert('Declined', 'Booking declined.');
      refresh();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error?.message || 'Failed to decline');
    } finally { setBusy(false); }
  };

  // MoMo escrow: funds held at booking → admin/sysadmin RELEASES (captures) after the trip.
  const needsRelease = (b: Booking) =>
    canReleasePayment && !!b.payment_hold_id &&
    b.payment_status !== 'released' && b.payment_status !== 'refunded';

  const releasePayment = (b: Booking) => {
    Alert.alert('Release Payment', `Release the held funds for booking #${b.id}?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Release', onPress: async () => {
        setBusy(true);
        try {
          await apiClient.post('/payments/release', { holdId: b.payment_hold_id, requestId: b.id });
          Alert.alert('Released', `Payment released for booking #${b.id}.`);
          refresh();
        } catch (e: any) {
          Alert.alert('Error', e.response?.data?.error?.message || 'Failed to release payment');
        } finally { setBusy(false); }
      } },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.tabs}>
        {TABS.map(t => (
          <TouchableOpacity key={t.key} style={[styles.tab, tab === t.key && styles.tabActive]} onPress={() => setTab(t.key)}>
            <Text style={[styles.tabText, tab === t.key && styles.tabTextActive]}>{t.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>
      ) : (
        <FlatList
          data={bookings}
          keyExtractor={b => String(b.id)}
          contentContainerStyle={{ padding: SIZES.padding }}
          refreshControl={<RefreshControl refreshing={false} onRefresh={refresh} />}
          renderItem={({ item }) => (
            <View style={styles.card}>
              <View style={styles.row}>
                <Text style={styles.title}>Booking #{item.id}</Text>
                {!!item.scheduled_time && <Text style={styles.time}>{new Date(item.scheduled_time).toLocaleString()}</Text>}
              </View>
              <Text style={styles.meta}>{item.client_name || 'Client'}</Text>
              {!!item.scene_address && <Text style={styles.meta}>From: {item.scene_address}</Text>}
              {!!item.destination_address && <Text style={styles.meta}>To: {item.destination_address}</Text>}
              {tab === 'pending' && (
                <View style={styles.actions}>
                  <TouchableOpacity style={styles.acceptBtn} onPress={() => openAssign(item.id)} disabled={busy}>
                    <Text style={styles.btnText}>Assign</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.declineBtn} onPress={() => { setRejectFor(item.id); setRejectReason(''); }} disabled={busy}>
                    <Text style={styles.btnText}>Decline</Text>
                  </TouchableOpacity>
                </View>
              )}
              {tab !== 'pending' && needsRelease(item) && (
                <TouchableOpacity style={styles.releaseBtn} onPress={() => releasePayment(item)} disabled={busy}>
                  <Text style={styles.btnText}>💵 Release Payment{item.agreed_amount_ugx ? ` · UGX ${Number(item.agreed_amount_ugx).toLocaleString()}` : ''}</Text>
                </TouchableOpacity>
              )}
              {tab !== 'pending' && item.payment_status === 'released' && (
                <Text style={styles.paidTag}>Paid ✓</Text>
              )}
            </View>
          )}
          ListEmptyComponent={<Text style={styles.empty}>No {tab} bookings.</Text>}
        />
      )}

      <Modal visible={rejectFor !== null} transparent animationType="slide" onRequestClose={() => setRejectFor(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Decline Booking #{rejectFor}</Text>
            <TextInput
              style={styles.reasonInput}
              value={rejectReason}
              onChangeText={setRejectReason}
              placeholder="Reason (optional)"
              multiline numberOfLines={3} textAlignVertical="top"
            />
            <TouchableOpacity style={styles.confirmDecline} onPress={confirmReject} disabled={busy}>
              <Text style={styles.btnText}>{busy ? 'Declining…' : 'Confirm Decline'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setRejectFor(null)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Assign ambulance modal — manual pick (no nearest-search) */}
      <Modal visible={assignFor !== null} transparent animationType="slide" onRequestClose={() => setAssignFor(null)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Assign Ambulance — #{assignFor}</Text>
            <Text style={styles.assignHint}>
              Roadworthy, free units{assignDistance != null ? ` · est. ${assignDistance} km` : ''}. Price = per-km (tenant-set) × vehicle class.
            </Text>
            {assignable.length === 0 ? (
              <Text style={styles.meta}>No assignable ambulances (in use, maintenance, or flagged).</Text>
            ) : (
              <FlatList
                style={{ maxHeight: 280 }}
                data={assignable}
                keyExtractor={a => String(a.id)}
                renderItem={({ item: a }) => (
                  <TouchableOpacity style={[styles.hospCard, chosenAmb === a.id && styles.hospChosen]} onPress={() => setChosenAmb(a.id)}>
                    <View style={styles.row}>
                      <Text style={styles.title}>{a.plate_number}{a.model ? ` · ${a.model}` : ''}</Text>
                      <Text style={styles.price}>{a.quote?.free ? 'Free' : `${(a.quote?.fareUgx ?? 0).toLocaleString()} UGX`}</Text>
                    </View>
                    <Text style={styles.meta}>
                      {a.ambulance_type || 'Standard'}{a.quote && !a.quote.free ? ` · ${a.quote.perKm}/km ×${a.quote.classMultiplier}` : ''}
                      {a.driver_name ? ` · ${a.driver_name}` : ' · no driver'}
                    </Text>
                  </TouchableOpacity>
                )}
              />
            )}
            <TextInput
              style={styles.reasonInput}
              value={agreedAmount}
              onChangeText={setAgreedAmount}
              placeholder="Agreed amount (optional, UGX)"
              keyboardType="numeric"
            />
            <TouchableOpacity style={[styles.confirmDecline, { backgroundColor: COLORS.success }, !chosenAmb && { opacity: 0.5 }]} onPress={doAssign} disabled={busy || !chosenAmb}>
              <Text style={styles.btnText}>{busy ? 'Assigning…' : 'Assign'}</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.cancelBtn} onPress={() => setAssignFor(null)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  tabs: { flexDirection: 'row', backgroundColor: COLORS.white, elevation: 1 },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent' },
  tabActive: { borderBottomColor: COLORS.primary },
  tabText: { fontSize: 13, fontFamily: FONTS.medium, color: COLORS.textSecondary },
  tabTextActive: { color: COLORS.primary, fontFamily: FONTS.bold },
  card: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 10, elevation: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 15, fontFamily: FONTS.bold, color: COLORS.text },
  time: { fontSize: 11, color: COLORS.textSecondary },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  actions: { flexDirection: 'row', gap: SIZES.padding, marginTop: SIZES.padding },
  acceptBtn: { flex: 1, height: 42, backgroundColor: COLORS.success, borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center' },
  declineBtn: { flex: 1, height: 42, backgroundColor: COLORS.danger, borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center' },
  btnText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 14 },
  releaseBtn: { marginTop: SIZES.padding, height: 42, backgroundColor: '#059669', borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center' },
  paidTag: { marginTop: SIZES.padding / 2, color: '#059669', fontFamily: FONTS.bold, fontSize: 13 },
  empty: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: SIZES.padding * 2, paddingBottom: SIZES.padding * 3 },
  modalTitle: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text, textAlign: 'center', marginBottom: SIZES.padding },
  reasonInput: { borderWidth: 1, borderColor: '#ddd', borderRadius: SIZES.borderRadius, padding: SIZES.padding, fontSize: 14, color: COLORS.text, minHeight: 80, backgroundColor: '#fafafa', marginBottom: SIZES.padding },
  confirmDecline: { height: 50, backgroundColor: COLORS.danger, borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center', marginBottom: SIZES.padding },
  cancelBtn: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { fontSize: 15, fontFamily: FONTS.medium, color: COLORS.textSecondary },
  assignHint: { fontSize: 12, color: COLORS.textSecondary, textAlign: 'center', marginBottom: SIZES.padding },
  hospCard: { borderWidth: 1, borderColor: '#e5e7eb', borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 8, backgroundColor: '#fafafa' },
  hospChosen: { borderColor: COLORS.success, borderWidth: 2, backgroundColor: '#F0FDF4' },
  price: { fontSize: 14, fontFamily: FONTS.bold, color: COLORS.text },
});

export default ScheduledBookingsScreen;
