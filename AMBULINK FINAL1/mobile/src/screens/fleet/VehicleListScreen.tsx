import React, { useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Modal, TextInput, Alert } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useListAmbulancesQuery } from '../../redux/api/endpoints';
import apiClient from '../../services/api';
import StatusBadge from '../../components/StatusBadge';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

const VehicleListScreen: React.FC = () => {
  const navigation = useNavigation();
  const { data, isLoading, refetch } = useListAmbulancesQuery({});

  // UC-HA14 / UC-FM5 / UC-SA: add a new ambulance to the (acting) tenant's fleet.
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [plate, setPlate] = useState('');
  const [model, setModel] = useState('');
  const [year, setYear] = useState('');
  const [capacity, setCapacity] = useState('1');

  const createAmbulance = async () => {
    if (!plate.trim()) { Alert.alert('Validation', 'Plate number is required'); return; }
    setSaving(true);
    try {
      await apiClient.post('/ambulances', {
        plate_number: plate.trim(),
        model: model.trim() || undefined,
        year: year ? parseInt(year, 10) : undefined,
        capacity: parseInt(capacity, 10) || 1,
      });
      setShowCreate(false);
      setPlate(''); setModel(''); setYear(''); setCapacity('1');
      refetch();
    } catch (err: any) {
      Alert.alert('Failed', err?.response?.data?.error?.message || err?.message || 'Could not add ambulance');
    } finally {
      setSaving(false);
    }
  };

  if (isLoading && !data) {
    return <LoadingSpinner fullScreen />;
  }

  const ambulances = data?.data?.ambulances || data?.data || [];

  return (
    <View style={styles.container}>
      <FlatList
        data={ambulances}
        keyExtractor={(item) => (item.id || item.ambulance_id).toString()}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            activeOpacity={0.75}
            onPress={() =>
              (navigation as any).navigate('VehicleDetails', { ambulanceId: item.id || item.ambulance_id })
            }
          >
            <View style={styles.cardLeft}>
              <View style={styles.iconWrap}>
                <Icon name="ambulance" size={28} color={COLORS.primary} />
              </View>
              <View style={styles.info}>
                <Text style={styles.plateNumber}>{item.plate_number}</Text>
                {item.model ? (
                  <Text style={styles.type}>{item.model}{item.year ? ` · ${item.year}` : ''}</Text>
                ) : null}
                {item.driver_name ? (
                  <View style={styles.driverRow}>
                    <Icon name="account" size={14} color={COLORS.textSecondary} />
                    <Text style={styles.driver}>{item.driver_name}</Text>
                  </View>
                ) : (
                  <View style={styles.driverRow}>
                    <Icon name="account-off" size={14} color={COLORS.textSecondary} />
                    <Text style={styles.driverNone}>No driver assigned</Text>
                  </View>
                )}
              </View>
            </View>
            <View style={styles.cardRight}>
              <StatusBadge status={item.status} />
              <Icon name="chevron-right" size={20} color={COLORS.textSecondary} style={styles.chevron} />
            </View>
          </TouchableOpacity>
        )}
        contentContainerStyle={styles.list}
        onRefresh={refetch}
        refreshing={isLoading}
        ListEmptyComponent={
          <EmptyState
            icon="ambulance-off"
            title="No Vehicles"
            message="No ambulances found in your fleet"
          />
        }
      />

      {/* Add ambulance */}
      <TouchableOpacity style={styles.fab} activeOpacity={0.85} onPress={() => setShowCreate(true)}>
        <Icon name="plus" size={28} color="#fff" />
      </TouchableOpacity>

      <Modal visible={showCreate} transparent animationType="slide" onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            <Text style={styles.modalTitle}>Add Ambulance</Text>
            <TextInput style={styles.input} placeholder="Plate number *" autoCapitalize="characters" value={plate} onChangeText={setPlate} />
            <TextInput style={styles.input} placeholder="Model (e.g. Toyota HiAce)" value={model} onChangeText={setModel} />
            <TextInput style={styles.input} placeholder="Year" keyboardType="number-pad" value={year} onChangeText={setYear} />
            <TextInput style={styles.input} placeholder="Capacity" keyboardType="number-pad" value={capacity} onChangeText={setCapacity} />
            <View style={styles.modalActions}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setShowCreate(false)} disabled={saving}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={createAmbulance} disabled={saving}>
                <Text style={styles.saveText}>{saving ? 'Saving…' : 'Add'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  list: {
    padding: SIZES.padding,
    paddingBottom: SIZES.padding * 2,
  },
  card: {
    backgroundColor: '#fff',
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  cardLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  iconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: `${COLORS.primary}15`,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SIZES.padding,
  },
  info: {
    flex: 1,
  },
  plateNumber: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 2,
  },
  type: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: 4,
  },
  driverRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  driver: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  driverNone: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
  },
  cardRight: {
    alignItems: 'flex-end',
    gap: 6,
  },
  chevron: {
    marginTop: 2,
  },
  fab: {
    position: 'absolute', right: SIZES.padding, bottom: SIZES.padding * 1.5,
    width: 56, height: 56, borderRadius: 28, backgroundColor: COLORS.primary,
    justifyContent: 'center', alignItems: 'center', elevation: 5,
  },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end' },
  modalSheet: { backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: SIZES.padding },
  modalTitle: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text, marginBottom: 12 },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 10, marginBottom: 10, fontFamily: FONTS.regular, color: COLORS.text },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 4 },
  modalBtn: { flex: 1, paddingVertical: 12, borderRadius: 8, alignItems: 'center' },
  cancelBtn: { backgroundColor: '#e5e7eb' },
  cancelText: { color: COLORS.text, fontFamily: FONTS.medium },
  saveBtn: { backgroundColor: COLORS.primary },
  saveText: { color: '#fff', fontFamily: FONTS.bold },
});

export default VehicleListScreen;
