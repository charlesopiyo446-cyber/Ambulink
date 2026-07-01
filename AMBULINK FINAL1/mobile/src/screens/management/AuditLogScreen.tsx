import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, FlatList, Alert, ActivityIndicator, RefreshControl } from 'react-native';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface AuditEntry {
  id: number; actor_id?: number; actor_role?: string; actor_name?: string;
  action: string; entity_type?: string; entity_id?: number;
  ip_address?: string; created_at: string;
}

const AuditLogScreen: React.FC = () => {
  const [logs, setLogs] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try { const res = await apiClient.get('/reports/audit-log', { params: { limit: 100 } }); setLogs(res.data?.data?.logs || []); }
    catch { Alert.alert('Error', 'Failed to load audit log'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  return (
    <FlatList
      style={styles.container}
      data={logs}
      keyExtractor={l => String(l.id)}
      contentContainerStyle={{ padding: SIZES.padding }}
      refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      renderItem={({ item }) => (
        <View style={styles.card}>
          <View style={styles.row}>
            <Text style={styles.action}>{item.action}</Text>
            <Text style={styles.time}>{new Date(item.created_at).toLocaleString()}</Text>
          </View>
          <Text style={styles.meta}>
            {item.actor_name || `User #${item.actor_id ?? '—'}`}{item.actor_role ? ` (${item.actor_role})` : ''}
            {item.entity_type ? ` → ${item.entity_type}${item.entity_id ? ` #${item.entity_id}` : ''}` : ''}
          </Text>
          {!!item.ip_address && <Text style={styles.ip}>IP: {item.ip_address}</Text>}
        </View>
      )}
      ListEmptyComponent={<Text style={styles.empty}>No audit entries.</Text>}
    />
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 8, elevation: 1 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  action: { fontSize: 13, fontFamily: FONTS.bold, color: COLORS.primary, flex: 1 },
  time: { fontSize: 10, color: COLORS.textSecondary },
  meta: { fontSize: 12, color: COLORS.text, marginTop: 4 },
  ip: { fontSize: 10, color: COLORS.textSecondary, marginTop: 2 },
  empty: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
});

export default AuditLogScreen;
