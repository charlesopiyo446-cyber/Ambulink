import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, Alert, ActivityIndicator, RefreshControl } from 'react-native';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface Detailed {
  status: string; uptime?: number; timestamp?: string;
  services: Record<string, { status: string; latency?: number }>;
}

const SystemHealthScreen: React.FC = () => {
  const [data, setData] = useState<Detailed | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const res = await apiClient.get('/health/detailed'); setData(res.data?.data || null); }
    catch { Alert.alert('Error', 'Failed to load system health'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  const services = data?.services || {};
  const allOk = Object.values(services).every(s => s.status === 'ok');
  const fmtUptime = (sec?: number) => {
    if (sec == null) return '—';
    const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    return `${h}h ${m}m`;
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={{ padding: SIZES.padding }} refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}>
      <View style={[styles.overall, { backgroundColor: allOk ? '#ECFDF5' : '#FEF2F2' }]}>
        <Text style={[styles.overallText, { color: allOk ? COLORS.success : COLORS.danger }]}>
          {allOk ? '● All systems operational' : '● Degraded — check services below'}
        </Text>
        <Text style={styles.uptime}>Uptime: {fmtUptime(data?.uptime)}</Text>
      </View>

      {Object.entries(services).map(([name, svc]) => (
        <View key={name} style={styles.serviceCard}>
          <View style={[styles.statusDot, { backgroundColor: svc.status === 'ok' ? COLORS.success : COLORS.danger }]} />
          <Text style={styles.serviceName}>{name.toUpperCase()}</Text>
          <View style={{ flex: 1 }} />
          {svc.latency != null && <Text style={styles.latency}>{svc.latency} ms</Text>}
          <Text style={[styles.serviceStatus, { color: svc.status === 'ok' ? COLORS.success : COLORS.danger }]}>{svc.status}</Text>
        </View>
      ))}
      {data?.timestamp && <Text style={styles.ts}>Checked {new Date(data.timestamp).toLocaleString()}</Text>}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  overall: { borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: SIZES.padding },
  overallText: { fontSize: 15, fontFamily: FONTS.bold },
  uptime: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  serviceCard: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 8, elevation: 1, gap: 10 },
  statusDot: { width: 12, height: 12, borderRadius: 6 },
  serviceName: { fontSize: 14, fontFamily: FONTS.bold, color: COLORS.text },
  latency: { fontSize: 12, color: COLORS.textSecondary, marginRight: 8 },
  serviceStatus: { fontSize: 13, fontFamily: FONTS.medium, textTransform: 'uppercase' },
  ts: { fontSize: 11, color: COLORS.textSecondary, textAlign: 'center', marginTop: SIZES.padding },
});

export default SystemHealthScreen;
