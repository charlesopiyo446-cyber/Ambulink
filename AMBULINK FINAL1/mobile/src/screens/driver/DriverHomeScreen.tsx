import React, { useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Switch, Alert, ScrollView } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { RootState, AppDispatch } from '../../redux/store';
import { toggleAvailabilityThunk, setEarnings, setTodayTrips } from '../../redux/slices/driverSlice';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import { formatCurrency } from '../../utils/formatters';
import LoadingSpinner from '../../components/LoadingSpinner';

const DriverHomeScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigation = useNavigation<any>();
  const { isAvailable, isDeployed, deployment, earnings, todayTrips } = useSelector((state: RootState) => state.driver);
  const user = useSelector((state: RootState) => state.auth.user);
  const [loading, setLoading] = useState(false);

  // Populate today's earnings + trips on the dashboard. These Redux fields had NO
  // producer, so the dashboard always showed "0 Trips Completed" / "UGX 0" even after
  // completing trips. Re-fetch every time the Home tab gains focus (e.g. returning from
  // a completed trip) so the numbers reflect the day's work.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const today = new Date().toLocaleDateString('en-CA'); // local YYYY-MM-DD
      apiClient
        .get('/reports/driver-earnings', { params: { startDate: today, endDate: today } })
        .then((res) => {
          if (!active) return;
          const d = res.data?.data;
          const row = Array.isArray(d) ? d[0] : d;
          if (row) {
            dispatch(setTodayTrips(Number(row.completed_trips) || 0));
            dispatch(setEarnings({ today: Number(row.estimated_earnings) || 0, week: 0, month: 0 }));
          }
        })
        .catch(() => {});
      return () => { active = false; };
    }, [dispatch]),
  );

  const handleToggleAvailability = async () => {
    setLoading(true);
    try {
      await dispatch(toggleAvailabilityThunk()).unwrap();
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to update availability');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={[styles.statusBanner, isAvailable ? styles.bannerOnline : styles.bannerOffline]}>
        <View style={styles.bannerLeft}>
          <Icon
            name={isAvailable ? 'check-circle' : 'minus-circle'}
            size={40}
            color="#fff"
          />
          <View>
            <Text style={styles.bannerGreeting}>Hello, {user?.fullName?.split(' ')[0] || 'Driver'}</Text>
            <Text style={styles.bannerStatus}>{isAvailable ? 'You are Online' : 'You are Offline'}</Text>
          </View>
        </View>
        <Switch
          value={isAvailable}
          onValueChange={handleToggleAvailability}
          trackColor={{ false: 'rgba(255,255,255,0.3)', true: 'rgba(255,255,255,0.5)' }}
          thumbColor="#fff"
          disabled={loading}
        />
      </View>

      {/* Deployment status card */}
      {isDeployed && deployment ? (
        <View style={styles.deployedCard}>
          <View style={styles.deployedCardLeft}>
            <Icon name="satellite-uplink" size={26} color={COLORS.success} />
            <View style={styles.deployedCardText}>
              <Text style={styles.deployedCardTitle}>Deployed & Tracking</Text>
              <Text style={styles.deployedCardSub}>
                {deployment.plateNumber || `Ambulance #${deployment.ambulanceId}`}
                {deployment.model ? ` · ${deployment.model}` : ''}
              </Text>
            </View>
          </View>
          <TouchableOpacity
            style={styles.deployedCardBtn}
            onPress={() => navigation.navigate('Deploy')}>
            <Text style={styles.deployedCardBtnText}>Details</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <TouchableOpacity
          style={styles.notDeployedCard}
          onPress={() => navigation.navigate('Deploy')}
          activeOpacity={0.8}>
          <Icon name="ambulance" size={22} color={COLORS.warning} />
          <View style={styles.notDeployedText}>
            <Text style={styles.notDeployedTitle}>Not Deployed</Text>
            <Text style={styles.notDeployedSub}>Tap to select an ambulance and start your shift</Text>
          </View>
          <Icon name="chevron-right" size={20} color={COLORS.textSecondary} />
        </TouchableOpacity>
      )}

      <View style={styles.statsContainer}>
        <View style={styles.statCard}>
          <View style={styles.statIconWrap}>
            <Icon name="cash" size={24} color={COLORS.success} />
          </View>
          <Text style={styles.statValue}>{formatCurrency(earnings?.today || 0)}</Text>
          <Text style={styles.statLabel}>Today's Earnings</Text>
        </View>

        <View style={styles.statCard}>
          <View style={styles.statIconWrap}>
            <Icon name="ambulance" size={24} color={COLORS.primary} />
          </View>
          <Text style={styles.statValue}>{todayTrips || 0}</Text>
          <Text style={styles.statLabel}>Trips Completed</Text>
        </View>
      </View>

      <View style={styles.infoCard}>
        <Icon
          name={isAvailable ? 'bell-ring' : 'bell-off'}
          size={22}
          color={isAvailable ? COLORS.primary : COLORS.textSecondary}
        />
        <Text style={styles.infoText}>
          {isAvailable
            ? 'You are online and ready to receive dispatch requests'
            : 'Toggle the switch above to start receiving requests'}
        </Text>
      </View>

      {isDeployed && (
        <TouchableOpacity
          style={styles.incidentBtn}
          onPress={() => navigation.navigate('IncidentReport')}
          activeOpacity={0.85}
        >
          <Icon name="alert-circle-outline" size={22} color={COLORS.warning} />
          <Text style={styles.incidentBtnText}>Report an Incident</Text>
          <Icon name="chevron-right" size={18} color={COLORS.warning} />
        </TouchableOpacity>
      )}

      {loading && <LoadingSpinner fullScreen />}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingBottom: SIZES.padding * 2,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIZES.padding * 1.5,
    paddingVertical: SIZES.padding * 2,
  },
  bannerOnline: {
    backgroundColor: COLORS.success,
  },
  bannerOffline: {
    backgroundColor: COLORS.textSecondary,
  },
  bannerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding,
  },
  bannerGreeting: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#fff',
    opacity: 0.9,
  },
  bannerStatus: {
    fontSize: 20,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  statsContainer: {
    flexDirection: 'row',
    padding: SIZES.padding,
    gap: SIZES.padding,
  },
  statCard: {
    flex: 1,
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
  statIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: COLORS.background,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding / 2,
  },
  statValue: {
    fontSize: 22,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  statLabel: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
    textAlign: 'center',
  },
  infoCard: {
    backgroundColor: `${COLORS.primary}12`,
    margin: SIZES.padding,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding,
    borderWidth: 1,
    borderColor: `${COLORS.primary}25`,
  },
  infoText: {
    flex: 1,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    lineHeight: 20,
  },
  deployedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: `${COLORS.success}12`,
    borderWidth: 1,
    borderColor: `${COLORS.success}30`,
    marginHorizontal: SIZES.padding,
    marginTop: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    gap: SIZES.padding,
  },
  deployedCardLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding * 0.75,
  },
  deployedCardText: {
    flex: 1,
  },
  deployedCardTitle: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: COLORS.success,
  },
  deployedCardSub: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  deployedCardBtn: {
    backgroundColor: COLORS.success,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: SIZES.borderRadius,
  },
  deployedCardBtnText: {
    fontSize: 12,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  notDeployedCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: `${COLORS.warning}10`,
    borderWidth: 1,
    borderColor: `${COLORS.warning}30`,
    marginHorizontal: SIZES.padding,
    marginTop: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    gap: SIZES.padding * 0.75,
  },
  notDeployedText: {
    flex: 1,
  },
  notDeployedTitle: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: COLORS.warning,
  },
  notDeployedSub: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  incidentBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: `${COLORS.warning}15`,
    borderWidth: 1,
    borderColor: `${COLORS.warning}40`,
    borderRadius: SIZES.borderRadius,
    marginHorizontal: SIZES.padding,
    marginTop: SIZES.padding / 2,
    marginBottom: SIZES.padding,
    paddingHorizontal: SIZES.padding,
    paddingVertical: 12,
    gap: SIZES.padding / 2,
  },
  incidentBtnText: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.medium,
    color: COLORS.warning,
  },
});

export default DriverHomeScreen;
