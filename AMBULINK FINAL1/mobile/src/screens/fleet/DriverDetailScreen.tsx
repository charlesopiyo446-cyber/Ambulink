import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, RefreshControl } from 'react-native';
import { RouteProp, useRoute } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

type RouteParams = { DriverDetail: { driverId: number; driver?: any } };

const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

const DriverDetailScreen: React.FC = () => {
  const route = useRoute<RouteProp<RouteParams, 'DriverDetail'>>();
  const { driverId, driver } = route.params;
  const [perf, setPerf] = useState<Record<string, any> | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const res = await apiClient.get(`/reports/driver-performance/${driverId}`);
      setPerf(res.data?.data || {});
    } catch {
      setPerf(null);
    } finally {
      setLoading(false);
    }
  }, [driverId]);
  useEffect(() => { load(); }, [load]);

  const metricEntries = perf
    ? Object.entries(perf).filter(([, v]) => typeof v !== 'object' || v === null)
    : [];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={{ padding: SIZES.padding }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
    >
      <View style={styles.profileCard}>
        <View style={styles.avatar}><Icon name="account" size={36} color={COLORS.primary} /></View>
        <Text style={styles.name}>{driver?.full_name || `Driver #${driverId}`}</Text>
        {!!driver?.phone && <Text style={styles.meta}>{driver.phone}</Text>}
        <View style={styles.badges}>
          {!!driver?.ambulance_plate && (
            <View style={styles.badge}><Icon name="ambulance" size={13} color={COLORS.primary} /><Text style={styles.badgeText}>{driver.ambulance_plate}</Text></View>
          )}
          <View style={[styles.badge, { backgroundColor: driver?.is_available ? '#ECFDF5' : '#F3F4F6' }]}>
            <Icon name="circle" size={10} color={driver?.is_available ? COLORS.success : COLORS.textSecondary} />
            <Text style={styles.badgeText}>{driver?.is_available ? 'Online' : 'Offline'}</Text>
          </View>
        </View>
      </View>

      <Text style={styles.sectionTitle}>Performance</Text>
      {loading ? (
        <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: SIZES.padding * 2 }} />
      ) : metricEntries.length ? (
        <View style={styles.metricsWrap}>
          {metricEntries.map(([k, v]) => (
            <View key={k} style={styles.metricCard}>
              <Text style={styles.metricValue}>{String(v ?? '—')}</Text>
              <Text style={styles.metricLabel}>{titleCase(k)}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>No performance data available.</Text>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  profileCard: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding * 1.5, alignItems: 'center', elevation: 2, marginBottom: SIZES.padding },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: `${COLORS.primary}15`, justifyContent: 'center', alignItems: 'center', marginBottom: 8 },
  name: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text },
  meta: { fontSize: 13, color: COLORS.textSecondary, marginTop: 2 },
  badges: { flexDirection: 'row', gap: 8, marginTop: 10 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#EEF2F7', paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12 },
  badgeText: { fontSize: 12, fontFamily: FONTS.medium, color: COLORS.text },
  sectionTitle: { fontSize: 15, fontFamily: FONTS.bold, color: COLORS.text, marginBottom: 10 },
  metricsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZES.padding },
  metricCard: { width: '47%', backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, elevation: 1 },
  metricValue: { fontSize: 22, fontFamily: FONTS.bold, color: COLORS.primary },
  metricLabel: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  empty: { color: COLORS.textSecondary, fontStyle: 'italic', textAlign: 'center', marginTop: SIZES.padding * 2 },
});

export default DriverDetailScreen;
