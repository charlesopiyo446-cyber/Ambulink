import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, Share, RefreshControl } from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../redux/store';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

type ReportType = 'dispatch' | 'performance' | 'sla' | 'financial' | 'trips';

interface ReportDef { key: ReportType; label: string; roles: string[]; }
const REPORTS: ReportDef[] = [
  { key: 'dispatch', label: 'Dispatch', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin', 'report_analyst', 'dispatcher'] },
  { key: 'performance', label: 'Driver Perf.', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin', 'report_analyst'] },
  { key: 'sla', label: 'SLA', roles: ['hospital_admin', 'hospital_sysadmin', 'super_admin', 'report_analyst'] },
  { key: 'financial', label: 'Financial', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin', 'report_analyst'] },
  { key: 'trips', label: 'Trip History', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin', 'report_analyst', 'dispatcher'] },
];

const titleCase = (s: string) => s.replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());

/** Shared reports console — mirrors the web report pages + CSV export. */
const ReportsHubScreen: React.FC = () => {
  const role = useSelector((s: RootState) => s.auth.user?.role) || '';
  const available = REPORTS.filter(r => r.roles.includes(role));
  const [active, setActive] = useState<ReportType>(available[0]?.key || 'dispatch');

  const [loading, setLoading] = useState(false);
  const [rows, setRows] = useState<any[]>([]);       // tabular data for list reports
  const [metrics, setMetrics] = useState<Record<string, any> | null>(null); // key/value reports
  const [drivers, setDrivers] = useState<any[]>([]);
  const [driverId, setDriverId] = useState<number | null>(null);

  const loadDrivers = useCallback(async () => {
    try {
      const res = await apiClient.get('/users', { params: { role: 'driver' } });
      const d = res.data?.data;
      setDrivers(d?.users || d || []);
    } catch { /* ignore */ }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setRows([]); setMetrics(null);
    try {
      if (active === 'dispatch') {
        const res = await apiClient.get('/reports/dispatch-metrics');
        setMetrics(res.data?.data || {});
      } else if (active === 'sla') {
        const res = await apiClient.get('/reports/sla-violations');
        const d = res.data?.data;
        setRows(d?.violations || d?.rows || (Array.isArray(d) ? d : []));
      } else if (active === 'financial') {
        const res = await apiClient.get('/reports/driver-earnings');
        const d = res.data?.data;
        setRows(d?.earnings || d?.rows || (Array.isArray(d) ? d : []));
      } else if (active === 'trips') {
        const res = await apiClient.get('/requests', { params: { limit: 100 } });
        const d = res.data?.data;
        setRows(d?.requests || d || []);
      } else if (active === 'performance') {
        if (!driverId) { setLoading(false); return; }
        const res = await apiClient.get(`/reports/driver-performance/${driverId}`);
        setMetrics(res.data?.data || {});
      }
    } catch {
      Alert.alert('Error', 'Failed to load report');
    } finally {
      setLoading(false);
    }
  }, [active, driverId]);

  useEffect(() => {
    if (active === 'performance' && drivers.length === 0) loadDrivers();
    load();
  }, [active, driverId, load, loadDrivers, drivers.length]);

  const exportCsv = async () => {
    try {
      let data: any[] = [];
      if (metrics) data = [flatten(metrics)];
      else data = rows.map(flatten);
      if (!data.length) { Alert.alert('Nothing to export', 'This report has no data.'); return; }
      const headers = Object.keys(data[0]);
      const csv = [
        headers.join(','),
        ...data.map(r => headers.map(h => csvCell(r[h])).join(',')),
      ].join('\n');
      await Share.share({ message: csv, title: `ambulink-${active}-report.csv` });
    } catch (e: any) {
      Alert.alert('Export failed', e.message || 'Could not export report');
    }
  };

  return (
    <View style={styles.container}>
      {/* Report selector */}
      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.selector} contentContainerStyle={styles.selectorContent}>
        {available.map(r => (
          <TouchableOpacity key={r.key} style={[styles.chip, active === r.key && styles.chipActive]} onPress={() => setActive(r.key)}>
            <Text style={[styles.chipText, active === r.key && styles.chipTextActive]}>{r.label}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      {/* Driver picker for performance report */}
      {active === 'performance' && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.driverBar} contentContainerStyle={styles.selectorContent}>
          {drivers.map(d => {
            const id = d.id ?? d.user_id;
            return (
              <TouchableOpacity key={id} style={[styles.driverChip, driverId === id && styles.chipActive]} onPress={() => setDriverId(id)}>
                <Text style={[styles.chipText, driverId === id && styles.chipTextActive]}>{d.full_name}</Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      )}

      <ScrollView
        style={styles.body}
        contentContainerStyle={{ padding: SIZES.padding }}
        refreshControl={<RefreshControl refreshing={false} onRefresh={load} />}
      >
        {loading ? (
          <ActivityIndicator size="large" color={COLORS.primary} style={{ marginTop: SIZES.padding * 3 }} />
        ) : active === 'performance' && !driverId ? (
          <Text style={styles.hint}>Select a driver above to view performance.</Text>
        ) : metrics ? (
          <View style={styles.metricsWrap}>
            {Object.entries(flatten(metrics)).map(([k, v]) => (
              <View key={k} style={styles.metricCard}>
                <Text style={styles.metricValue}>{String(v)}</Text>
                <Text style={styles.metricLabel}>{titleCase(k)}</Text>
              </View>
            ))}
          </View>
        ) : rows.length ? (
          rows.map((r, i) => (
            <View key={r.id ?? i} style={styles.rowCard}>
              {Object.entries(flatten(r)).slice(0, 6).map(([k, v]) => (
                <View key={k} style={styles.kvRow}>
                  <Text style={styles.kvKey}>{titleCase(k)}</Text>
                  <Text style={styles.kvVal} numberOfLines={1}>{String(v ?? '—')}</Text>
                </View>
              ))}
            </View>
          ))
        ) : (
          <Text style={styles.hint}>No data for this report.</Text>
        )}
      </ScrollView>

      <TouchableOpacity style={styles.exportBtn} onPress={exportCsv}>
        <Text style={styles.exportText}>Export CSV</Text>
      </TouchableOpacity>
    </View>
  );
};

// Flatten one level of nested objects so reports render/export cleanly.
function flatten(obj: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      for (const [k2, v2] of Object.entries(v)) out[`${k}_${k2}`] = v2;
    } else if (Array.isArray(v)) {
      out[k] = v.length;
    } else {
      out[k] = v;
    }
  }
  return out;
}

function csvCell(value: any): string {
  if (value == null) return '';
  const s = String(value);
  return (s.includes(',') || s.includes('"') || s.includes('\n')) ? `"${s.replace(/"/g, '""')}"` : s;
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  selector: { maxHeight: 52, backgroundColor: COLORS.white, flexGrow: 0 },
  driverBar: { maxHeight: 48, backgroundColor: '#F8FAFC', flexGrow: 0 },
  selectorContent: { paddingHorizontal: SIZES.padding, alignItems: 'center', gap: 8 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 18, backgroundColor: '#EEF2F7' },
  driverChip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#EEF2F7' },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 13, fontFamily: FONTS.medium, color: COLORS.textSecondary },
  chipTextActive: { color: '#fff', fontFamily: FONTS.bold },
  body: { flex: 1 },
  hint: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
  metricsWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: SIZES.padding },
  metricCard: { width: '47%', backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, elevation: 1 },
  metricValue: { fontSize: 22, fontFamily: FONTS.bold, color: COLORS.primary },
  metricLabel: { fontSize: 12, color: COLORS.textSecondary, marginTop: 4 },
  rowCard: { backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 8, elevation: 1 },
  kvRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 2 },
  kvKey: { fontSize: 12, color: COLORS.textSecondary, flex: 1 },
  kvVal: { fontSize: 12, fontFamily: FONTS.medium, color: COLORS.text, flex: 1, textAlign: 'right' },
  exportBtn: { height: 50, backgroundColor: COLORS.primary, borderRadius: SIZES.borderRadius, justifyContent: 'center', alignItems: 'center', margin: SIZES.padding },
  exportText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 15 },
});

export default ReportsHubScreen;
