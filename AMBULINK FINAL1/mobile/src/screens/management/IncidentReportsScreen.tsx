import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Alert, ActivityIndicator, RefreshControl } from 'react-native';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface Incident {
  id: number; incident_type: string; severity?: string; description: string;
  driver_name?: string; ambulance_plate?: string; resolution_status: string;
  incident_time: string; request_id?: number;
}

const SEVERITY_COLOR: Record<string, string> = { low: COLORS.success, medium: COLORS.warning, high: '#F97316', critical: COLORS.danger };
const STATUS_COLOR: Record<string, string> = { reported: COLORS.warning, under_review: COLORS.secondary, resolved: COLORS.success, closed: COLORS.offline };
const NEXT_STATUS: Record<string, string> = { reported: 'under_review', under_review: 'resolved', resolved: 'closed' };

const IncidentReportsScreen: React.FC = () => {
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const res = await apiClient.get('/incidents', { params: { limit: 100 } }); setIncidents(res.data?.data?.incidents || []); }
    catch { Alert.alert('Error', 'Failed to load incidents'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const advance = (item: Incident) => {
    const next = NEXT_STATUS[item.resolution_status];
    if (!next) return;
    Alert.alert('Update Incident', `Mark incident #${item.id} as "${next.replace('_', ' ')}"?`, [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Confirm', onPress: async () => {
        try { await apiClient.patch(`/incidents/${item.id}/status`, { resolution_status: next }); load(); }
        catch (e: any) { Alert.alert('Error', e.response?.data?.error?.message || 'Failed'); }
      } },
    ]);
  };

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  return (
    <FlatList
      style={styles.container}
      data={incidents}
      keyExtractor={i => String(i.id)}
      contentContainerStyle={{ padding: SIZES.padding }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.type}>{item.incident_type?.toUpperCase()}</Text>
            {!!item.severity && <View style={[styles.badge, { backgroundColor: SEVERITY_COLOR[item.severity] || COLORS.offline }]}><Text style={styles.badgeText}>{item.severity}</Text></View>}
            <View style={{ flex: 1 }} />
            <View style={[styles.statusBadge, { borderColor: STATUS_COLOR[item.resolution_status] || COLORS.border }]}>
              <Text style={[styles.statusText, { color: STATUS_COLOR[item.resolution_status] || COLORS.textSecondary }]}>{item.resolution_status?.replace('_', ' ')}</Text>
            </View>
          </View>
          <Text style={styles.desc}>{item.description}</Text>
          <Text style={styles.meta}>{item.driver_name || 'Driver'} • {item.ambulance_plate || '—'}{item.request_id ? ` • Req #${item.request_id}` : ''}</Text>
          <Text style={styles.time}>{new Date(item.incident_time).toLocaleString()}</Text>
          {NEXT_STATUS[item.resolution_status] && (
            <TouchableOpacity style={styles.actionBtn} onPress={() => advance(item)}>
              <Text style={styles.actionText}>Mark {NEXT_STATUS[item.resolution_status].replace('_', ' ')}</Text>
            </TouchableOpacity>
          )}
        </View>
      )}
      ListEmptyComponent={<Text style={styles.empty}>No incident reports.</Text>}
    />
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 10, elevation: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  type: { fontSize: 13, fontFamily: FONTS.bold, color: COLORS.text, letterSpacing: 0.5 },
  badge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  badgeText: { fontSize: 10, color: '#fff', fontFamily: FONTS.medium, textTransform: 'capitalize' },
  statusBadge: { borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  statusText: { fontSize: 10, fontFamily: FONTS.medium, textTransform: 'capitalize' },
  desc: { fontSize: 14, color: COLORS.text, marginTop: 8 },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 6 },
  time: { fontSize: 11, color: COLORS.textSecondary, marginTop: 2 },
  actionBtn: { marginTop: 10, alignSelf: 'flex-start', backgroundColor: '#EFF6FF', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8 },
  actionText: { color: '#1D4ED8', fontFamily: FONTS.medium, fontSize: 13, textTransform: 'capitalize' },
  empty: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
});

export default IncidentReportsScreen;
