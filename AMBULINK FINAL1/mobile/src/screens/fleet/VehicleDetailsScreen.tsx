import React, { useState } from 'react';
import { View, Text, ScrollView, StyleSheet, TouchableOpacity, Modal, TextInput, Alert } from 'react-native';
import { RouteProp, useRoute, useNavigation } from '@react-navigation/native';
import { useGetAmbulanceQuery } from '../../redux/api/endpoints';
import apiClient from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';

function daysUntil(dateStr?: string): number | null {
  if (!dateStr) return null;
  const diff = new Date(dateStr).getTime() - Date.now();
  return Math.ceil(diff / (1000 * 60 * 60 * 24));
}

type RouteParams = {
  VehicleDetails: {
    ambulanceId: number;
  };
};

const VehicleDetailsScreen: React.FC = () => {
  const route = useRoute<RouteProp<RouteParams, 'VehicleDetails'>>();
  const navigation = useNavigation();
  const { ambulanceId } = route.params;
  const { data, isLoading, refetch } = useGetAmbulanceQuery(ambulanceId);

  // UC-HA14 / UC-FM5 / UC-SA9: edit, change status, or deactivate the ambulance.
  const [showEdit, setShowEdit] = useState(false);
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [capacity, setCapacity] = useState('');
  const [saving, setSaving] = useState(false);

  const setStatus = async (status: string) => {
    try {
      await apiClient.patch(`/ambulances/${ambulanceId}/status`, { status });
      refetch();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.error?.message || 'Could not update status');
    }
  };

  const saveEdit = async () => {
    setSaving(true);
    try {
      await apiClient.patch(`/ambulances/${ambulanceId}`, {
        model: model.trim() || undefined,
        year: year ? parseInt(year, 10) : undefined,
        capacity: capacity ? parseInt(capacity, 10) : undefined,
      });
      setShowEdit(false);
      refetch();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.error?.message || 'Could not update ambulance');
    } finally {
      setSaving(false);
    }
  };

  const deactivate = () => {
    Alert.alert('Deactivate ambulance', 'This removes the vehicle from the active fleet. Continue?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Deactivate', style: 'destructive', onPress: async () => {
          try {
            await apiClient.delete(`/ambulances/${ambulanceId}`);
            (navigation as any).goBack();
          } catch (err: any) {
            Alert.alert('Failed', err?.response?.data?.error?.message || 'Could not deactivate');
          }
        },
      },
    ]);
  };

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  const ambulance = data?.data;
  if (!ambulance) return null;

  const openEdit = () => {
    setModel(ambulance.model || '');
    setYear(ambulance.year ? String(ambulance.year) : '');
    setCapacity(ambulance.capacity ? String(ambulance.capacity) : '');
    setShowEdit(true);
  };

  return (
    <ScrollView style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.plateNumber}>{ambulance.plate_number}</Text>
        <StatusBadge status={ambulance.status} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Vehicle Information</Text>
        <DetailRow label="Type" value={ambulance.ambulance_type || 'N/A'} />
        {ambulance.model && <DetailRow label="Model" value={ambulance.model} />}
        {ambulance.year && <DetailRow label="Year" value={String(ambulance.year)} />}
        <DetailRow label="Status" value={ambulance.status} />
        {ambulance.vin && <DetailRow label="VIN" value={ambulance.vin} />}
      </View>

      {/* Fleet Health */}
      {(ambulance.fuel_level != null || ambulance.insurance_expiry || ambulance.maintenance_due_date) && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Fleet Health</Text>
          {ambulance.fuel_level != null && (
            <View style={styles.row}>
              <Text style={styles.label}>Fuel Level</Text>
              <Text style={[styles.value, ambulance.fuel_level < 20 && styles.alertRed]}>
                {ambulance.fuel_level}%{ambulance.fuel_level < 20 ? ' ⚠ Low' : ''}
              </Text>
            </View>
          )}
          {ambulance.insurance_expiry && (() => {
            const d = daysUntil(ambulance.insurance_expiry);
            const isWarning = d != null && d <= 30;
            return (
              <View style={styles.row}>
                <Text style={styles.label}>Insurance Expiry</Text>
                <Text style={[styles.value, isWarning && styles.alertRed]}>
                  {new Date(ambulance.insurance_expiry).toLocaleDateString()}
                  {isWarning ? ` (${d}d)` : ''}
                </Text>
              </View>
            );
          })()}
          {ambulance.maintenance_due_date && (() => {
            const d = daysUntil(ambulance.maintenance_due_date);
            const isWarning = d != null && d <= 7;
            return (
              <View style={styles.row}>
                <Text style={styles.label}>Maintenance Due</Text>
                <Text style={[styles.value, isWarning && styles.alertOrange]}>
                  {new Date(ambulance.maintenance_due_date).toLocaleDateString()}
                  {isWarning ? ` (${d}d)` : ''}
                </Text>
              </View>
            );
          })()}
        </View>
      )}

      {ambulance.driver_name && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Current Driver</Text>
          <DetailRow label="Name" value={ambulance.driver_name} />
        </View>
      )}

      {/* Manage (UC-HA14 / UC-FM5 / UC-SA9) */}
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Manage</Text>
        <TouchableOpacity style={styles.actionBtn} onPress={openEdit}>
          <Text style={styles.actionBtnText}>✏️  Edit Details</Text>
        </TouchableOpacity>
        <Text style={styles.statusLabel}>Set status</Text>
        <View style={styles.statusRow}>
          {['available', 'maintenance', 'offline'].map(s => (
            <TouchableOpacity
              key={s}
              style={[styles.statusChip, ambulance.status === s && styles.statusChipActive]}
              onPress={() => setStatus(s)}
            >
              <Text style={[styles.statusChipText, ambulance.status === s && styles.statusChipTextActive]}>{s}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity style={[styles.actionBtn, styles.dangerBtn]} onPress={deactivate}>
          <Text style={[styles.actionBtnText, styles.dangerText]}>🗑  Deactivate Ambulance</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={showEdit} transparent animationType="slide" onRequestClose={() => setShowEdit(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.sectionTitle}>Edit Ambulance</Text>
            <TextInput style={styles.input} placeholder="Model" value={model} onChangeText={setModel} />
            <TextInput style={styles.input} placeholder="Year" keyboardType="number-pad" value={year} onChangeText={setYear} />
            <TextInput style={styles.input} placeholder="Capacity" keyboardType="number-pad" value={capacity} onChangeText={setCapacity} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setShowEdit(false)} disabled={saving}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={saveEdit} disabled={saving}>
                <Text style={styles.saveText}>{saving ? 'Saving…' : 'Save'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
};

const DetailRow: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <View style={styles.row}>
    <Text style={styles.label}>{label}</Text>
    <Text style={styles.value}>{value}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    backgroundColor: '#fff',
    padding: SIZES.padding * 2,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  plateNumber: {
    fontSize: 24,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  section: {
    backgroundColor: '#fff',
    marginTop: SIZES.padding,
    padding: SIZES.padding * 1.5,
  },
  sectionTitle: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: SIZES.padding,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: SIZES.padding,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  label: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
  },
  value: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
  },
  alertRed: {
    color: COLORS.danger,
    fontFamily: FONTS.medium,
  },
  alertOrange: {
    color: '#F97316',
    fontFamily: FONTS.medium,
  },
  actionBtn: { backgroundColor: '#F3F4F6', borderRadius: 8, paddingVertical: 12, paddingHorizontal: 14, marginTop: 8 },
  actionBtnText: { fontSize: 15, fontFamily: FONTS.medium, color: COLORS.text },
  dangerBtn: { backgroundColor: '#FEF2F2', marginTop: 14 },
  dangerText: { color: COLORS.danger },
  statusLabel: { fontSize: 13, fontFamily: FONTS.medium, color: COLORS.textSecondary, marginTop: 14, marginBottom: 6 },
  statusRow: { flexDirection: 'row', gap: 8 },
  statusChip: { flex: 1, paddingVertical: 10, borderRadius: 8, alignItems: 'center', backgroundColor: '#F3F4F6' },
  statusChipActive: { backgroundColor: COLORS.primary },
  statusChipText: { fontSize: 13, fontFamily: FONTS.medium, color: COLORS.textSecondary, textTransform: 'capitalize' },
  statusChipTextActive: { color: '#fff' },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: SIZES.padding * 1.5 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10, fontFamily: FONTS.regular, color: COLORS.text },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  cancelBtn: { backgroundColor: '#e5e7eb' },
  cancelText: { color: COLORS.text, fontFamily: FONTS.medium },
  saveBtn: { backgroundColor: COLORS.primary },
  saveText: { color: '#fff', fontFamily: FONTS.bold },
});

export default VehicleDetailsScreen;
