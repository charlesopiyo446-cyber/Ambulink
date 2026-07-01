import React, { useState } from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useGetDriverEarningsQuery } from '../../redux/api/endpoints';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import { formatCurrency, formatDate } from '../../utils/formatters';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

const PERIODS = [
  { key: 'today', label: 'Today', icon: 'calendar-today' },
  { key: 'week', label: 'Week', icon: 'calendar-week' },
  { key: 'month', label: 'Month', icon: 'calendar-month' },
];

const pad = (n: number) => String(n).padStart(2, '0');
const fmtDate = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const getPeriodRange = (period: string) => {
  const now = new Date();
  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  if (period === 'today') return { startDate: fmtDate(now), endDate: fmtDate(tomorrow) };
  if (period === 'week') {
    const weekAgo = new Date(now);
    weekAgo.setDate(weekAgo.getDate() - 7);
    return { startDate: fmtDate(weekAgo), endDate: fmtDate(tomorrow) };
  }
  const monthAgo = new Date(now);
  monthAgo.setDate(monthAgo.getDate() - 30);
  return { startDate: fmtDate(monthAgo), endDate: fmtDate(tomorrow) };
};

const EarningsScreen: React.FC = () => {
  const [period, setPeriod] = useState('today');
  const { data, isLoading } = useGetDriverEarningsQuery(getPeriodRange(period));

  const rows: any[] = Array.isArray(data?.data) ? data.data : [];
  const totalCompleted = rows.reduce((sum: number, r: any) => sum + (r.completed_trips || 0), 0);
  const totalEstimated = rows.reduce((sum: number, r: any) => sum + (r.estimated_earnings || 0), 0);

  return (
    <View style={styles.container}>
      <View style={styles.heroBanner}>
        <Icon name="cash-multiple" size={36} color="#fff" />
        <View style={styles.heroText}>
          <Text style={styles.heroAmount}>{formatCurrency(totalEstimated)}</Text>
          <Text style={styles.heroLabel}>Estimated Earnings</Text>
        </View>
      </View>

      <View style={styles.tabs}>
        {PERIODS.map((p) => (
          <TouchableOpacity
            key={p.key}
            style={[styles.tab, period === p.key && styles.tabActive]}
            onPress={() => setPeriod(p.key)}
          >
            <Icon name={p.icon} size={18} color={period === p.key ? COLORS.primary : COLORS.textSecondary} />
            <Text style={[styles.tabLabel, period === p.key && styles.tabLabelActive]}>{p.label}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Icon name="ambulance" size={24} color={COLORS.primary} />
          <Text style={styles.summaryValue}>{totalCompleted}</Text>
          <Text style={styles.summaryLabel}>Trips Done</Text>
        </View>
        <View style={styles.summaryCard}>
          <Icon name="cash" size={24} color={COLORS.success} />
          <Text style={styles.summaryValue}>{formatCurrency(totalEstimated)}</Text>
          <Text style={styles.summaryLabel}>Earned</Text>
        </View>
      </View>

      {isLoading ? (
        <LoadingSpinner />
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(item, index) => `${item.driver_id || index}`}
          renderItem={({ item }) => (
            <View style={styles.tripCard}>
              <View style={styles.tripLeft}>
                <View style={styles.tripIconWrap}>
                  <Icon name="check-circle" size={22} color={COLORS.success} />
                </View>
                <View>
                  <Text style={styles.tripDriver}>{item.driver_name || 'You'}</Text>
                  <View style={styles.tripMeta}>
                    <Icon name="ambulance" size={13} color={COLORS.textSecondary} />
                    <Text style={styles.tripMetaText}>{item.completed_trips} trips completed</Text>
                  </View>
                </View>
              </View>
              <Text style={styles.tripFare}>{formatCurrency(item.estimated_earnings || 0)}</Text>
            </View>
          )}
          contentContainerStyle={styles.list}
          ListEmptyComponent={
            <EmptyState
              icon="cash-off"
              title="No Earnings Yet"
              message="Complete trips to start earning"
            />
          }
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  heroBanner: {
    backgroundColor: COLORS.primary,
    paddingVertical: SIZES.padding * 2,
    paddingHorizontal: SIZES.padding * 2,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding * 1.5,
  },
  heroText: {},
  heroAmount: {
    fontSize: 30,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  heroLabel: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#fff',
    opacity: 0.85,
  },
  tabs: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SIZES.padding,
    gap: 6,
    borderBottomWidth: 2,
    borderBottomColor: 'transparent',
  },
  tabActive: {
    borderBottomColor: COLORS.primary,
  },
  tabLabel: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
  },
  tabLabelActive: {
    color: COLORS.primary,
    fontFamily: FONTS.bold,
  },
  summaryRow: {
    flexDirection: 'row',
    padding: SIZES.padding,
    gap: SIZES.padding,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: '#fff',
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    elevation: 1,
    gap: 4,
  },
  summaryValue: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  summaryLabel: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  list: {
    paddingHorizontal: SIZES.padding,
    paddingBottom: SIZES.padding * 2,
  },
  tripCard: {
    backgroundColor: '#fff',
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    elevation: 1,
  },
  tripLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding,
    flex: 1,
  },
  tripIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: `${COLORS.success}15`,
    justifyContent: 'center',
    alignItems: 'center',
  },
  tripDriver: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 2,
  },
  tripMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tripMetaText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  tripFare: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.success,
  },
});

export default EarningsScreen;
