import React, { useState, useEffect, useCallback } from 'react';
import { View, Text, ScrollView, StyleSheet, RefreshControl, TouchableOpacity, Alert } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useGetDashboardMetricsQuery } from '../../redux/api/endpoints';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';

const AdminDashboardScreen: React.FC = () => {
  const { data, isLoading, refetch } = useGetDashboardMetricsQuery(undefined, {
    pollingInterval: 30000,
  });

  // Reachability for emergency alerts. When "Busy", new-emergency alerts skip this
  // admin and go to the tenant's other available admins (they cover for them).
  const [available, setAvailable] = useState(true);
  const [togglingAvail, setTogglingAvail] = useState(false);
  // Tenant life-safety readiness snapshot — RED when no admin is online to approve
  // releases (emergencies would escalate/fail), or ambulances are below the floor.
  const [tenantAvail, setTenantAvail] = useState<any>(null);

  useEffect(() => {
    apiClient.get('/users/me/availability')
      .then(res => setAvailable(res.data?.data?.available !== false))
      .catch(() => {});
    let alive = true;
    const pull = () => apiClient.get('/tenants/availability')
      .then(res => { if (alive) setTenantAvail(res.data?.data ?? null); })
      .catch(() => {});
    pull();
    const t = setInterval(pull, 15000);
    return () => { alive = false; clearInterval(t); };
  }, []);

  const toggleAvailability = useCallback(async () => {
    const next = !available;
    setTogglingAvail(true);
    setAvailable(next); // optimistic
    try {
      await apiClient.patch('/users/me/availability', { available: next });
    } catch {
      setAvailable(!next); // revert on failure
      Alert.alert('Error', 'Could not update availability. Try again.');
    } finally {
      setTogglingAvail(false);
    }
  }, [available]);

  if (isLoading && !data) {
    return <LoadingSpinner fullScreen />;
  }

  const metrics = data?.data || {};

  return (
    <ScrollView
      style={styles.container}
      refreshControl={<RefreshControl refreshing={isLoading} onRefresh={refetch} />}
    >
      <View style={styles.heroBanner}>
        <Icon name="shield-cross" size={32} color="#fff" />
        <View>
          <Text style={styles.heroTitle}>Dispatch Control</Text>
          <Text style={styles.heroSub}>Live system overview</Text>
        </View>
      </View>

      {/* Life-safety readiness — RED when no admin online to approve / ambulances below floor */}
      {tenantAvail?.policyEnabled && (() => {
        const noAdmin = (tenantAvail.admins?.online ?? 1) === 0;
        const ambBelow = tenantAvail.ambulances && tenantAvail.ambulances.available < tenantAvail.ambulances.floor;
        const ambAt = tenantAvail.ambulances && tenantAvail.ambulances.available === tenantAvail.ambulances.floor;
        if (!noAdmin && !ambBelow && !ambAt) return null;
        const red = noAdmin || ambBelow;
        return (
          <View style={[styles.availBanner, { backgroundColor: red ? '#DC2626' : '#FEF3C7' }]}>
            <Text style={[styles.availBannerTitle, { color: red ? '#fff' : '#92400E' }]}>
              {noAdmin ? '🛑 No admin online — emergencies cannot be approved'
                : ambBelow ? '🛑 Ambulances below the safety floor'
                : '⚠️ Availability at the minimum floor'}
            </Text>
            <Text style={[styles.availBannerSub, { color: red ? '#FECACA' : '#B45309' }]}>
              Ambulances {tenantAvail.ambulances.available}/floor {tenantAvail.ambulances.floor}  ·  Admins online {tenantAvail.admins.online}/on-duty {tenantAvail.admins.available}
            </Text>
          </View>
        );
      })()}

      {/* Availability toggle — "Call Busy" so colleagues cover emergency alerts */}
      <TouchableOpacity
        style={[styles.availCard, { borderLeftColor: available ? COLORS.success : COLORS.textSecondary }]}
        onPress={toggleAvailability}
        disabled={togglingAvail}
        activeOpacity={0.8}
      >
        <Icon
          name={available ? 'bell-ring' : 'bell-off'}
          size={26}
          color={available ? COLORS.success : COLORS.textSecondary}
        />
        <View style={styles.availTextWrap}>
          <Text style={styles.availTitle}>
            {available ? 'Available for emergencies' : 'Busy — not receiving alerts'}
          </Text>
          <Text style={styles.availSub}>
            {available
              ? 'Tap to mark Busy — your colleagues will cover incoming alerts'
              : 'Tap to become Available again'}
          </Text>
        </View>
        <View style={[styles.availPill, { backgroundColor: available ? COLORS.success : COLORS.textSecondary }]}>
          <Text style={styles.availPillText}>{available ? 'ON' : 'OFF'}</Text>
        </View>
      </TouchableOpacity>

      <Text style={styles.gridLabel}>Key Metrics</Text>
      <View style={styles.grid}>
        <MetricCard
          icon="clipboard-alert"
          label="Pending Requests"
          value={metrics.pendingRequests ?? 0}
          color={COLORS.warning}
        />
        <MetricCard
          icon="ambulance"
          label="Active Trips"
          value={metrics.activeTrips ?? 0}
          color={COLORS.primary}
        />
        <MetricCard
          icon="check-circle"
          label="Available Units"
          value={metrics.availableAmbulances ?? 0}
          color={COLORS.success}
        />
        <MetricCard
          icon="shield-check"
          label="SLA Compliance"
          value={`${metrics.slaPercentageToday ?? 0}%`}
          color={COLORS.secondary}
        />
      </View>

      {metrics.recentRequests?.length > 0 && (
        <>
          <Text style={styles.gridLabel}>Recent Requests</Text>
          <View style={styles.recentCard}>
            {metrics.recentRequests.slice(0, 5).map((req: any, idx: number) => (
              <View key={req.id || idx} style={[styles.recentRow, idx === 4 && styles.recentRowLast]}>
                <Icon
                  name={req.status === 'completed' ? 'check-circle' : req.status === 'pending' ? 'clock-outline' : 'ambulance'}
                  size={18}
                  color={req.status === 'completed' ? COLORS.success : req.status === 'pending' ? COLORS.warning : COLORS.primary}
                />
                <Text style={styles.recentType}>
                  {req.emergencyType ? req.emergencyType.replace('_', ' ') : 'Request'} #{req.id}
                </Text>
                <Text style={styles.recentStatus}>{req.status?.replace(/_/g, ' ')}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </ScrollView>
  );
};

const MetricCard: React.FC<{
  icon: string;
  label: string;
  value: string | number;
  color: string;
}> = ({ icon, label, value, color }) => (
  <View style={styles.card}>
    <View style={[styles.cardIconWrap, { backgroundColor: `${color}18` }]}>
      <Icon name={icon} size={28} color={color} />
    </View>
    <Text style={styles.cardValue}>{value}</Text>
    <Text style={styles.cardLabel}>{label}</Text>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  heroBanner: {
    backgroundColor: COLORS.primary,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZES.padding * 2,
    paddingVertical: SIZES.padding * 1.5,
    gap: SIZES.padding,
  },
  heroTitle: {
    fontSize: 20,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  heroSub: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#fff',
    opacity: 0.85,
  },
  availBanner: {
    marginHorizontal: SIZES.padding,
    marginTop: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding * 1.5,
    paddingVertical: SIZES.padding,
  },
  availBannerTitle: {
    fontSize: 14,
    fontFamily: FONTS.bold,
  },
  availBannerSub: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    marginTop: 3,
  },
  availCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: SIZES.padding,
    marginTop: SIZES.padding,
    padding: SIZES.padding * 1.1,
    borderRadius: SIZES.borderRadius,
    borderLeftWidth: 5,
    elevation: 2,
    gap: SIZES.padding,
  },
  availTextWrap: { flex: 1 },
  availTitle: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  availSub: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  availPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 12,
  },
  availPillText: {
    color: '#fff',
    fontFamily: FONTS.bold,
    fontSize: 12,
  },
  gridLabel: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    paddingHorizontal: SIZES.padding * 1.5,
    paddingTop: SIZES.padding * 1.5,
    paddingBottom: SIZES.padding / 2,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: SIZES.padding,
    gap: SIZES.padding,
    paddingBottom: SIZES.padding / 2,
  },
  card: {
    flex: 1,
    minWidth: '45%',
    backgroundColor: '#fff',
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  cardIconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding / 2,
  },
  cardValue: {
    fontSize: 26,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  cardLabel: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  recentCard: {
    backgroundColor: '#fff',
    marginHorizontal: SIZES.padding,
    marginBottom: SIZES.padding * 2,
    borderRadius: SIZES.borderRadius,
    elevation: 2,
    overflow: 'hidden',
  },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZES.padding,
    paddingVertical: SIZES.padding * 0.75,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SIZES.padding / 2,
  },
  recentRowLast: {
    borderBottomWidth: 0,
  },
  recentType: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    textTransform: 'capitalize',
  },
  recentStatus: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textTransform: 'capitalize',
  },
});

export default AdminDashboardScreen;
