import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator, RefreshControl } from 'react-native';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface AmbItem { id: number; plate_number: string; fuel_level?: number; insurance_expiry?: string; maintenance_due_date?: string; status?: string; }
interface Health {
  lowFuel: AmbItem[]; maintenanceDue: AmbItem[]; insuranceExpiring: AmbItem[]; offline: AmbItem[];
  summary: { lowFuelCount: number; maintenanceDueCount: number; insuranceExpiringCount: number; offlineCount: number };
}

const FleetHealthScreen: React.FC = () => {
  const [data, setData] = useState<Health | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const res = await apiClient.get('/ambulances/fleet-health'); setData(res.data?.data || null); }
    catch { Alert.alert('Error', 'Failed to load fleet health'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  const s = data?.summary;
  const section = (title: string, color: string, items: AmbItem[], detail: (a: AmbItem) => string) => (
    <View style={styles.section}>
      <View style={styles.sectionHeader}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text style={styles.sectionTitle}>{title}</Text>
        <Text style={styles.count}>{items.length}</Text>
      </View>
      {items.length === 0 ? <Text style={styles.none}>None</Text> : items.map(a => (
        <View key={a.id} style={styles.itemRow}>
          <Text style={styles.plate}>{a.plate_number}</Text>
          <Text style={styles.detail}>{detail(a)}</Text>
        </View>
      ))}
    </View>
  );

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: SIZES.padding }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <View style={styles.summaryRow}>
        <Summary label="Low Fuel" value={s?.lowFuelCount ?? 0} color={COLORS.danger} />
        <Summary label="Maint. Due" value={s?.maintenanceDueCount ?? 0} color={COLORS.warning} />
        <Summary label="Insurance" value={s?.insuranceExpiringCount ?? 0} color="#F97316" />
        <Summary label="Offline" value={s?.offlineCount ?? 0} color={COLORS.offline} />
      </View>
      {section('Low Fuel (<20%)', COLORS.danger, data?.lowFuel || [], a => a.fuel_level != null ? `${a.fuel_level}%` : '')}
      {section('Maintenance Due', COLORS.warning, data?.maintenanceDue || [], a => a.maintenance_due_date ? new Date(a.maintenance_due_date).toLocaleDateString() : '')}
      {section('Insurance Expiring', '#F97316', data?.insuranceExpiring || [], a => a.insurance_expiry ? new Date(a.insurance_expiry).toLocaleDateString() : '')}
      {section('Offline Vehicles', COLORS.offline, data?.offline || [], a => a.status || 'offline')}
    </ScrollView>
  );
};

const Summary: React.FC<{ label: string; value: number; color: string }> = ({ label, value, color }) => (
  <View style={styles.summaryCard}>
    <Text style={[styles.summaryValue, { color }]}>{value}</Text>
    <Text style={styles.summaryLabel}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  summaryRow: { flexDirection: 'row', gap: 8, marginBottom: SIZES.padding },
  summaryCard: { flex: 1, backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, paddingVertical: 12, alignItems: 'center', elevation: 1 },
  summaryValue: { fontSize: 22, fontFamily: FONTS.bold },
  summaryLabel: { fontSize: 10, color: COLORS.textSecondary, marginTop: 2, textAlign: 'center' },
  section: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 10, elevation: 1 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 8 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  sectionTitle: { fontSize: 14, fontFamily: FONTS.bold, color: COLORS.text, flex: 1 },
  count: { fontSize: 13, fontFamily: FONTS.bold, color: COLORS.textSecondary },
  none: { fontSize: 12, color: COLORS.textSecondary, fontStyle: 'italic' },
  itemRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6, borderTopWidth: 1, borderTopColor: COLORS.border },
  plate: { fontSize: 13, fontFamily: FONTS.medium, color: COLORS.text },
  detail: { fontSize: 13, color: COLORS.textSecondary },
});

export default FleetHealthScreen;
