import React from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useListRequestsQuery } from '../../redux/api/endpoints';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import { num, isValidCoord } from '../../utils/coords';

const STATUS_ICON: Record<string, { icon: string; color: string }> = {
  completed: { icon: 'check-circle', color: COLORS.success },
  cancelled: { icon: 'close-circle', color: COLORS.textSecondary },
  cancelled_admin: { icon: 'close-circle', color: COLORS.textSecondary },
  pending: { icon: 'clock-outline', color: COLORS.warning },
  in_progress: { icon: 'ambulance', color: COLORS.primary },
  transporting: { icon: 'hospital-box', color: COLORS.secondary },
  failed: { icon: 'alert-circle', color: COLORS.danger },
};

const RequestHistoryScreen: React.FC = () => {
  const navigation = useNavigation();
  const { data, isLoading, refetch } = useListRequestsQuery({});

  if (isLoading && !data) {
    return <LoadingSpinner fullScreen />;
  }

  const requests = data?.data?.requests || data?.data || [];

  return (
    <View style={styles.container}>
      <FlatList
        data={requests}
        keyExtractor={(item) => item.id.toString()}
        renderItem={({ item }) => {
          const statusMeta = STATUS_ICON[item.status] || { icon: 'help-circle', color: COLORS.textSecondary };
          const isEmergency = item.request_type === 'emergency';
          return (
            <TouchableOpacity
              style={styles.card}
              activeOpacity={0.75}
              onPress={() => (navigation as any).navigate('RequestDetails', { requestId: item.id })}
            >
              <View style={[styles.typeTag, isEmergency ? styles.emergencyTag : styles.nonEmergencyTag]}>
                <Icon
                  name={isEmergency ? 'alert-circle' : 'calendar-clock'}
                  size={16}
                  color={isEmergency ? '#fff' : COLORS.primary}
                />
              </View>
              <View style={styles.info}>
                <Text style={styles.requestType}>
                  {isEmergency ? 'Emergency' : 'Non-Emergency'} Request
                </Text>
                <View style={styles.metaRow}>
                  <Icon name="map-marker" size={13} color={COLORS.textSecondary} />
                  <Text style={styles.meta} numberOfLines={1}>
                    {item.scene_address || (isValidCoord(item.scene_lat, item.scene_lng) ? `${num(item.scene_lat).toFixed(4)}, ${num(item.scene_lng).toFixed(4)}` : 'Location N/A')}
                  </Text>
                </View>
                <View style={styles.metaRow}>
                  <Icon name="calendar" size={13} color={COLORS.textSecondary} />
                  <Text style={styles.meta}>
                    {item.created_at ? new Date(item.created_at).toLocaleDateString() : '—'}
                  </Text>
                </View>
              </View>
              <View style={styles.statusWrap}>
                <Icon name={statusMeta.icon} size={22} color={statusMeta.color} />
                <Text style={[styles.statusLabel, { color: statusMeta.color }]}>
                  {item.status?.replace(/_/g, ' ')}
                </Text>
                {item.status === 'completed' && (
                  <TouchableOpacity
                    style={styles.rateBtn}
                    onPress={(e) => {
                      e.stopPropagation?.();
                      (navigation as any).navigate('Feedback', { requestId: item.id });
                    }}
                  >
                    <Icon name="star-outline" size={14} color={COLORS.warning} />
                    <Text style={styles.rateBtnText}>Rate</Text>
                  </TouchableOpacity>
                )}
                {item.status !== 'completed' && <Icon name="chevron-right" size={18} color={COLORS.textSecondary} />}
              </View>
            </TouchableOpacity>
          );
        }}
        contentContainerStyle={styles.list}
        onRefresh={refetch}
        refreshing={isLoading}
        ListEmptyComponent={
          <EmptyState
            icon="history"
            title="No Request History"
            message="Your past ambulance requests will appear here"
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  list: {
    padding: SIZES.padding,
    paddingBottom: SIZES.padding * 2,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
    flexDirection: 'row',
    alignItems: 'center',
    padding: SIZES.padding,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  typeTag: {
    width: 40,
    height: 40,
    borderRadius: 20,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SIZES.padding,
  },
  emergencyTag: {
    backgroundColor: COLORS.danger,
  },
  nonEmergencyTag: {
    backgroundColor: `${COLORS.primary}15`,
  },
  info: {
    flex: 1,
    gap: 3,
  },
  requestType: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  meta: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    flex: 1,
  },
  statusWrap: {
    alignItems: 'center',
    gap: 3,
    minWidth: 56,
  },
  statusLabel: {
    fontSize: 10,
    fontFamily: FONTS.medium,
    textTransform: 'capitalize',
    textAlign: 'center',
  },
  rateBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: `${COLORS.warning}15`,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
    gap: 2,
    marginTop: 2,
  },
  rateBtnText: {
    fontSize: 10,
    fontFamily: FONTS.medium,
    color: COLORS.warning,
  },
});

export default RequestHistoryScreen;
