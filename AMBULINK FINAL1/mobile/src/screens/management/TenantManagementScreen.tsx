import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Modal,
  TextInput, Alert, ActivityIndicator, ScrollView,
} from 'react-native';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface Tenant {
  id: number; name: string; type: string; district: string; region?: string;
  coverage_radius_km?: number; contact_phone: string; contact_email?: string;
  dpo_email?: string; rate_card?: any; is_active: number;
}

const TYPES = ['hospital', 'independent', 'government'];

const TenantManagementScreen: React.FC = () => {
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editId, setEditId] = useState<number | null>(null);

  const [name, setName] = useState('');
  const [type, setType] = useState('hospital');
  const [district, setDistrict] = useState('');
  const [region, setRegion] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [dpoEmail, setDpoEmail] = useState('');
  const [coverage, setCoverage] = useState('');
  const [baseFare, setBaseFare] = useState('');
  const [perKm, setPerKm] = useState('');
  const [waitingPerMin, setWaitingPerMin] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try { const res = await apiClient.get('/tenants', { params: { limit: 100 } }); setTenants(res.data?.data?.tenants || []); }
    catch { Alert.alert('Error', 'Failed to load tenants'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const resetForm = () => {
    setName(''); setDistrict(''); setRegion(''); setContactPhone(''); setContactEmail('');
    setDpoEmail(''); setCoverage(''); setBaseFare(''); setPerKm(''); setWaitingPerMin('');
    setType('hospital'); setEditId(null);
  };

  const openCreate = () => { resetForm(); setShowCreate(true); };

  // UC-SA2: edit an existing tenant — prefill the shared form, save via PATCH.
  const openEdit = (t: Tenant) => {
    let rc: any = {};
    try { rc = typeof t.rate_card === 'string' ? JSON.parse(t.rate_card) : (t.rate_card || {}); } catch { rc = {}; }
    setEditId(t.id);
    setName(t.name || ''); setType(t.type || 'hospital'); setDistrict(t.district || '');
    setRegion(t.region || ''); setContactPhone(t.contact_phone || ''); setContactEmail(t.contact_email || '');
    setDpoEmail(t.dpo_email || ''); setCoverage(t.coverage_radius_km != null ? String(t.coverage_radius_km) : '');
    setBaseFare(rc.base_fare != null ? String(rc.base_fare) : '');
    setPerKm(rc.per_km != null ? String(rc.per_km) : '');
    setWaitingPerMin(rc.waiting_charge_per_min != null ? String(rc.waiting_charge_per_min) : '');
    setShowCreate(true);
  };

  const save = async () => {
    if (name.trim().length < 3) return Alert.alert('Validation', 'Name must be at least 3 characters');
    if (!district.trim()) return Alert.alert('Validation', 'District is required');
    if (!contactPhone.trim()) return Alert.alert('Validation', 'Contact phone is required');
    setSaving(true);
    // Backend validator requires rate_card (when present) to be a JSON STRING (isJSON()).
    const rateCard = (baseFare || perKm || waitingPerMin)
      ? JSON.stringify({
          base_fare: parseFloat(baseFare) || 0,
          per_km: parseFloat(perKm) || 0,
          waiting_charge_per_min: parseFloat(waitingPerMin) || 0,
        })
      : undefined;
    const payload = {
      name: name.trim(), type, district: district.trim(), contact_phone: contactPhone.trim(),
      ...(region.trim() ? { region: region.trim() } : {}),
      ...(contactEmail.trim() ? { contact_email: contactEmail.trim() } : {}),
      ...(dpoEmail.trim() ? { dpo_email: dpoEmail.trim() } : {}),
      ...(coverage ? { coverage_radius_km: parseFloat(coverage) } : {}),
      ...(rateCard ? { rate_card: rateCard } : {}),
    };
    try {
      if (editId) {
        await apiClient.patch(`/tenants/${editId}`, payload);
        Alert.alert('Success', 'Tenant updated');
      } else {
        await apiClient.post('/tenants', payload);
        Alert.alert('Success', 'Tenant created');
      }
      setShowCreate(false); resetForm(); load();
    } catch (e: any) { Alert.alert('Error', e.response?.data?.error?.message || 'Failed to save tenant'); }
    finally { setSaving(false); }
  };

  const deactivate = (t: Tenant) => {
    Alert.alert('Deactivate Tenant', `Disable ${t.name} and suspend its users/ambulances?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Deactivate', style: 'destructive', onPress: async () => {
        try { await apiClient.delete(`/tenants/${t.id}`); load(); }
        catch (e: any) { Alert.alert('Error', e.response?.data?.error?.message || 'Failed'); }
      } },
    ]);
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  return (
    <View style={styles.container}>
      <FlatList
        data={tenants}
        keyExtractor={t => String(t.id)}
        contentContainerStyle={{ padding: SIZES.padding }}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={styles.cardHeader}>
              <Text style={styles.name}>{item.name}</Text>
              <View style={[styles.statusBadge, { backgroundColor: item.is_active ? '#ECFDF5' : '#FEF2F2' }]}>
                <Text style={[styles.statusBadgeText, { color: item.is_active ? COLORS.success : COLORS.danger }]}>{item.is_active ? 'Active' : 'Inactive'}</Text>
              </View>
            </View>
            <Text style={styles.meta}>{item.type} • {item.district}{item.region ? `, ${item.region}` : ''}</Text>
            <Text style={styles.meta}>📞 {item.contact_phone}</Text>
            {!!item.contact_email && <Text style={styles.meta}>✉️ {item.contact_email}</Text>}
            {item.coverage_radius_km != null && <Text style={styles.meta}>Coverage: {item.coverage_radius_km} km</Text>}
            <View style={styles.cardActions}>
              <TouchableOpacity style={styles.editBtn} onPress={() => openEdit(item)}>
                <Text style={styles.editText}>Edit</Text>
              </TouchableOpacity>
              {!!item.is_active && (
                <TouchableOpacity style={styles.deactivateBtn} onPress={() => deactivate(item)}>
                  <Text style={styles.deactivateText}>Deactivate</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No tenants yet.</Text>}
      />
      <TouchableOpacity style={styles.fab} onPress={openCreate} activeOpacity={0.85}>
        <Text style={styles.fabText}>+ New Tenant</Text>
      </TouchableOpacity>

      <Modal visible={showCreate} animationType="slide" transparent onRequestClose={() => { setShowCreate(false); resetForm(); }}>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>{editId ? 'Edit Tenant' : 'Onboard Tenant'}</Text>
            <ScrollView style={styles.modalScroll} keyboardShouldPersistTaps="handled">
            <TextInput style={styles.input} placeholder="Organisation name" value={name} onChangeText={setName} placeholderTextColor={COLORS.textSecondary} />
            <Text style={styles.label}>Type</Text>
            <View style={styles.typeRow}>
              {TYPES.map(tp => (
                <TouchableOpacity key={tp} style={[styles.typeChip, type === tp && styles.typeChipActive]} onPress={() => setType(tp)}>
                  <Text style={[styles.typeChipText, type === tp && styles.typeChipTextActive]}>{tp}</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput style={styles.input} placeholder="District" value={district} onChangeText={setDistrict} placeholderTextColor={COLORS.textSecondary} />
            <TextInput style={styles.input} placeholder="Region (optional)" value={region} onChangeText={setRegion} placeholderTextColor={COLORS.textSecondary} />
            <TextInput style={styles.input} placeholder="Contact phone (+2567...)" value={contactPhone} onChangeText={setContactPhone} keyboardType="phone-pad" placeholderTextColor={COLORS.textSecondary} />
            <TextInput style={styles.input} placeholder="Contact email (optional)" value={contactEmail} onChangeText={setContactEmail} keyboardType="email-address" autoCapitalize="none" placeholderTextColor={COLORS.textSecondary} />
            <TextInput style={styles.input} placeholder="DPO email (optional)" value={dpoEmail} onChangeText={setDpoEmail} keyboardType="email-address" autoCapitalize="none" placeholderTextColor={COLORS.textSecondary} />
            <TextInput style={styles.input} placeholder="Coverage radius km (optional)" value={coverage} onChangeText={setCoverage} keyboardType="numeric" placeholderTextColor={COLORS.textSecondary} />
            <Text style={styles.label}>Rate Card (UGX, optional)</Text>
            <View style={styles.rateRow}>
              <TextInput style={[styles.input, styles.rateInput]} placeholder="Base fare" value={baseFare} onChangeText={setBaseFare} keyboardType="numeric" placeholderTextColor={COLORS.textSecondary} />
              <TextInput style={[styles.input, styles.rateInput]} placeholder="Per km" value={perKm} onChangeText={setPerKm} keyboardType="numeric" placeholderTextColor={COLORS.textSecondary} />
              <TextInput style={[styles.input, styles.rateInput]} placeholder="Wait/min" value={waitingPerMin} onChangeText={setWaitingPerMin} keyboardType="numeric" placeholderTextColor={COLORS.textSecondary} />
            </View>
            </ScrollView>
            <View style={styles.modalBtns}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => { setShowCreate(false); resetForm(); }} disabled={saving}><Text style={styles.cancelText}>Cancel</Text></TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={save} disabled={saving}><Text style={styles.saveText}>{saving ? 'Saving...' : (editId ? 'Save' : 'Create')}</Text></TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 10, elevation: 1 },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  name: { fontSize: 16, fontFamily: FONTS.bold, color: COLORS.text, flex: 1 },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 3 },
  statusBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  statusBadgeText: { fontSize: 10, fontFamily: FONTS.medium },
  cardActions: { flexDirection: 'row', gap: 10, marginTop: 10 },
  editBtn: { alignSelf: 'flex-start', backgroundColor: '#EEF2FF', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  editText: { color: '#4338CA', fontFamily: FONTS.medium, fontSize: 13 },
  deactivateBtn: { alignSelf: 'flex-start', backgroundColor: '#FEF2F2', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  deactivateText: { color: COLORS.danger, fontFamily: FONTS.medium, fontSize: 13 },
  empty: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
  fab: { position: 'absolute', bottom: SIZES.padding, alignSelf: 'center', backgroundColor: COLORS.primary, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 28, elevation: 4 },
  fabText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modal: { backgroundColor: COLORS.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: SIZES.padding * 1.5, maxHeight: '88%' },
  modalScroll: { flexGrow: 0 },
  modalTitle: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text, marginBottom: SIZES.padding },
  rateRow: { flexDirection: 'row', gap: 8 },
  rateInput: { flex: 1 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, padding: 12, marginBottom: 10, color: COLORS.text },
  label: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 6, fontFamily: FONTS.medium },
  typeRow: { flexDirection: 'row', gap: 8, marginBottom: 10 },
  typeChip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 16, backgroundColor: '#F3F4F6' },
  typeChipActive: { backgroundColor: COLORS.primary },
  typeChipText: { fontSize: 12, color: COLORS.textSecondary, fontFamily: FONTS.medium, textTransform: 'capitalize' },
  typeChipTextActive: { color: '#fff' },
  modalBtns: { flexDirection: 'row', gap: 12, marginTop: 4 },
  modalBtn: { flex: 1, padding: 14, borderRadius: 8, alignItems: 'center' },
  cancelBtn: { backgroundColor: '#F3F4F6' },
  saveBtn: { backgroundColor: COLORS.primary },
  cancelText: { color: COLORS.text, fontFamily: FONTS.medium },
  saveText: { color: '#fff', fontFamily: FONTS.bold },
});

export default TenantManagementScreen;
