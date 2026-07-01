import React, { useState } from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Linking, Alert, ScrollView,
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { RootState, AppDispatch } from '../../redux/store';
import { useUpdateDriverStatusMutation } from '../../redux/api/endpoints';
import { setActiveAssignment } from '../../redux/slices/driverSlice';
import StatusBadge from '../../components/StatusBadge';
import { formatRelativeTime } from '../../utils/formatters';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import EmptyState from '../../components/EmptyState';

// Backend assignment status flow: en_route → on_scene → on_board → completed
const STATUS_FLOW: Record<string, { next: string; label: string; icon: string; color: string }> = {
  en_route: {
    next: 'on_scene',
    label: "I've Arrived at Scene",
    icon: 'map-marker-check',
    color: COLORS.warning,
  },
  on_scene: {
    next: 'on_board',
    label: 'Client On Board — Start Transport',
    icon: 'hospital-box',
    color: COLORS.primary,
  },
};

const BANNER_COLORS: Record<string, string> = {
  en_route: COLORS.warning,
  on_scene: COLORS.primary,
  on_board: '#7B2FBE',
};

const BANNER_ICONS: Record<string, string> = {
  en_route: 'ambulance',
  on_scene: 'map-marker-check',
  on_board: 'hospital-box',
};

const ActiveTripScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigation = useNavigation<any>();
  const { activeAssignment } = useSelector((state: RootState) => state.driver);
  const [updateStatus] = useUpdateDriverStatusMutation();
  const [updating, setUpdating] = useState(false);

  if (!activeAssignment) {
    return (
      <EmptyState
        icon="ambulance-off"
        title="No Active Trip"
        message="You don't have any active trips at the moment"
      />
    );
  }

  const handleCall = () => {
    if (activeAssignment.client_phone) {
      Linking.openURL(`tel:${activeAssignment.client_phone}`);
    }
  };

  const handleNavigate = () => {
    navigation.navigate('Home', {
      screen: 'Navigation',
      params: { requestId: activeAssignment.id },
    });
  };

  const handleComplete = () => {
    navigation.navigate('Home', {
      screen: 'TripComplete',
      params: { requestId: activeAssignment.id },
    });
  };

  const handleStatusUpdate = async () => {
    const flow = STATUS_FLOW[activeAssignment.status];
    if (!flow) return;
    setUpdating(true);
    try {
      await updateStatus({ requestId: activeAssignment.id, status: flow.next }).unwrap();
      dispatch(setActiveAssignment({ ...activeAssignment, status: flow.next }));
    } catch (error: any) {
      Alert.alert('Update Failed', error.message || 'Failed to update trip status');
    } finally {
      setUpdating(false);
    }
  };

  const statusAction = STATUS_FLOW[activeAssignment.status];
  const isOnBoard = activeAssignment.status === 'on_board';
  const bannerColor = BANNER_COLORS[activeAssignment.status] || COLORS.primary;
  const bannerIcon = BANNER_ICONS[activeAssignment.status] || 'ambulance';

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={[styles.statusBanner, { backgroundColor: bannerColor }]}>
        <Icon name={bannerIcon} size={38} color="#fff" />
        <View style={styles.bannerText}>
          <Text style={styles.bannerTitle}>Active Trip</Text>
          <Text style={styles.bannerStatus}>
            {activeAssignment.status.replace(/_/g, ' ').toUpperCase()}
          </Text>
        </View>
        <StatusBadge status={activeAssignment.status} />
      </View>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Trip Details</Text>
        <InfoRow
          icon="clock-outline"
          label="Started"
          value={formatRelativeTime(activeAssignment.created_at)}
        />
        <InfoRow
          icon="map-marker"
          label="Scene Location"
          value={activeAssignment.scene_address || 'Emergency scene'}
        />
        <InfoRow
          icon="alert-circle"
          label="Emergency Type"
          value={(activeAssignment.emergency_type || 'General').replace(/_/g, ' ')}
        />
        <InfoRow
          icon="identifier"
          label="Request ID"
          value={`#${activeAssignment.id}`}
          last
        />
      </View>

      <TouchableOpacity style={styles.navButton} onPress={handleNavigate} activeOpacity={0.8}>
        <Icon name="navigation" size={22} color="#fff" />
        <Text style={styles.navButtonText}>Open Navigation Map</Text>
      </TouchableOpacity>

      {statusAction && (
        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: statusAction.color }, updating && styles.disabled]}
          onPress={handleStatusUpdate}
          disabled={updating}
          activeOpacity={0.8}
        >
          <Icon name={statusAction.icon} size={22} color="#fff" />
          <Text style={styles.actionButtonText}>
            {updating ? 'Updating...' : statusAction.label}
          </Text>
        </TouchableOpacity>
      )}

      {isOnBoard && (
        <TouchableOpacity
          style={[styles.actionButton, { backgroundColor: COLORS.success }]}
          onPress={handleComplete}
          activeOpacity={0.8}
        >
          <Icon name="check-circle" size={22} color="#fff" />
          <Text style={styles.actionButtonText}>Complete Trip</Text>
        </TouchableOpacity>
      )}

      {activeAssignment.client_phone && (
        <TouchableOpacity style={styles.callButton} onPress={handleCall} activeOpacity={0.8}>
          <Icon name="phone" size={22} color="#fff" />
          <Text style={styles.callButtonText}>Call Client</Text>
        </TouchableOpacity>
      )}
    </ScrollView>
  );
};

const InfoRow: React.FC<{ icon: string; label: string; value: string; last?: boolean }> = ({
  icon, label, value, last,
}) => (
  <View style={[styles.infoRow, last && styles.infoRowLast]}>
    <Icon name={icon} size={20} color={COLORS.primary} />
    <View style={styles.infoContent}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  </View>
);

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    paddingBottom: SIZES.padding * 3,
  },
  statusBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZES.padding * 1.5,
    paddingVertical: SIZES.padding * 1.75,
    gap: SIZES.padding,
  },
  bannerText: {
    flex: 1,
  },
  bannerTitle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#fff',
    opacity: 0.85,
  },
  bannerStatus: {
    fontSize: 18,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  card: {
    backgroundColor: '#fff',
    margin: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
    overflow: 'hidden',
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: SIZES.padding,
    paddingTop: SIZES.padding,
    paddingBottom: SIZES.padding / 2,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZES.padding,
    paddingVertical: SIZES.padding * 0.85,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    gap: SIZES.padding,
  },
  infoRowLast: {
    borderBottomWidth: 0,
  },
  infoContent: {
    flex: 1,
  },
  infoLabel: {
    fontSize: 11,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: 2,
  },
  infoValue: {
    fontSize: 15,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    textTransform: 'capitalize',
  },
  navButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.primary,
    marginHorizontal: SIZES.padding,
    marginBottom: SIZES.padding,
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.borderRadius,
    elevation: 2,
    gap: SIZES.padding / 2,
  },
  navButtonText: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  actionButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: SIZES.padding,
    marginBottom: SIZES.padding,
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.borderRadius,
    elevation: 2,
    gap: SIZES.padding / 2,
  },
  actionButtonText: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
  disabled: {
    opacity: 0.6,
  },
  callButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.success,
    marginHorizontal: SIZES.padding,
    marginBottom: SIZES.padding,
    padding: SIZES.padding * 1.25,
    borderRadius: SIZES.borderRadius,
    elevation: 2,
    gap: SIZES.padding / 2,
  },
  callButtonText: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
});

export default ActiveTripScreen;
