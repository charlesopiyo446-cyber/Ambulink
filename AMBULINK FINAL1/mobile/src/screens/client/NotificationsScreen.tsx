import React, { useCallback } from 'react';
import {
  View, Text, FlatList, TouchableOpacity, StyleSheet, RefreshControl,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useGetNotificationsQuery, useMarkNotificationReadMutation, useMarkAllNotificationsReadMutation } from '../../redux/api/endpoints';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';

const TYPE_ICONS: Record<string, { icon: string; color: string }> = {
  // Mobile-native types
  emergency: { icon: 'ambulance', color: '#EF4444' },
  booking: { icon: 'calendar-check', color: '#3B82F6' },
  assignment: { icon: 'account-check', color: '#8B5CF6' },
  completion: { icon: 'check-circle', color: '#10B981' },
  payment: { icon: 'cash-check', color: '#F59E0B' },
  system: { icon: 'bell', color: '#6B7280' },
  fleet: { icon: 'truck-check', color: '#059669' },
  // Web/backend types (aliases)
  dispatch_request: { icon: 'ambulance', color: '#EF4444' },
  request_accepted: { icon: 'check-circle', color: '#10B981' },
  request_cancelled: { icon: 'close-circle', color: '#EF4444' },
  no_units_available: { icon: 'alert-circle', color: '#F97316' },
  booking_reminder: { icon: 'calendar-clock', color: '#3B82F6' },
  driver_status: { icon: 'ambulance', color: '#3B82F6' },
  incident: { icon: 'alert-octagon', color: '#EF4444' },
  broadcast: { icon: 'bullhorn', color: '#8B5CF6' },
};

const NotificationsScreen: React.FC = () => {
  const { data, isLoading, refetch, isFetching } = useGetNotificationsQuery({ limit: 50 });
  const [markRead] = useMarkNotificationReadMutation();
  const [markAllRead] = useMarkAllNotificationsReadMutation();

  const notifications = data?.data?.notifications || [];
  const unreadCount = data?.data?.unread || 0;

  const handleMarkRead = useCallback(async (id: number) => {
    try { await markRead(id).unwrap(); } catch {}
  }, [markRead]);

  const handleMarkAll = useCallback(async () => {
    try { await markAllRead({}).unwrap(); } catch {}
  }, [markAllRead]);

  const renderItem = ({ item }: { item: any }) => {
    const typeInfo = TYPE_ICONS[item.notification_type] || TYPE_ICONS.system;
    return (
      <TouchableOpacity
        style={[styles.item, !item.read_status && styles.itemUnread]}
        onPress={() => !item.read_status && handleMarkRead(item.id)}
        activeOpacity={0.7}
      >
        <View style={[styles.iconWrap, { backgroundColor: typeInfo.color + '15' }]}>
          <Icon name={typeInfo.icon} size={22} color={typeInfo.color} />
        </View>
        <View style={styles.itemContent}>
          <Text style={[styles.itemTitle, !item.read_status && styles.itemTitleUnread]} numberOfLines={1}>
            {item.title}
          </Text>
          <Text style={styles.itemMessage} numberOfLines={2}>{item.message}</Text>
          <Text style={styles.itemTime}>{new Date(item.created_at).toLocaleString()}</Text>
        </View>
        {!item.read_status && <View style={styles.unreadDot} />}
      </TouchableOpacity>
    );
  };

  if (isLoading) return <LoadingSpinner fullScreen />;

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.headerTitle}>Notifications</Text>
          {unreadCount > 0 && (
            <Text style={styles.headerSub}>{unreadCount} unread</Text>
          )}
        </View>
        {unreadCount > 0 && (
          <TouchableOpacity style={styles.markAllBtn} onPress={handleMarkAll}>
            <Text style={styles.markAllText}>Mark all read</Text>
          </TouchableOpacity>
        )}
      </View>

      <FlatList
        data={notifications}
        renderItem={renderItem}
        keyExtractor={item => String(item.id)}
        refreshControl={<RefreshControl refreshing={isFetching} onRefresh={refetch} tintColor={COLORS.primary} />}
        contentContainerStyle={notifications.length === 0 ? styles.emptyContainer : { paddingBottom: 20 }}
        ListEmptyComponent={
          <View style={styles.emptyWrap}>
            <Icon name="bell-off-outline" size={56} color={COLORS.textSecondary} />
            <Text style={styles.emptyText}>No notifications yet</Text>
            <Text style={styles.emptySubText}>You'll see alerts for dispatch, bookings, and payments here.</Text>
          </View>
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIZES.padding,
    paddingTop: SIZES.padding,
    paddingBottom: 12,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  headerTitle: { fontSize: FONTS.h3, fontWeight: '700', color: COLORS.text },
  headerSub: { fontSize: FONTS.small, color: COLORS.primary, marginTop: 2 },
  markAllBtn: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 8, backgroundColor: COLORS.primary + '15' },
  markAllText: { fontSize: FONTS.small, color: COLORS.primary, fontWeight: '600' },
  item: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    padding: SIZES.padding,
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  itemUnread: { backgroundColor: '#EFF6FF' },
  iconWrap: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', marginRight: 12, flexShrink: 0 },
  itemContent: { flex: 1 },
  itemTitle: { fontSize: FONTS.body, color: COLORS.text, marginBottom: 3 },
  itemTitleUnread: { fontWeight: '700' },
  itemMessage: { fontSize: FONTS.small, color: COLORS.textSecondary, lineHeight: 18 },
  itemTime: { fontSize: 11, color: COLORS.textSecondary, marginTop: 4 },
  unreadDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.primary, marginTop: 6, marginLeft: 8 },
  emptyContainer: { flex: 1 },
  emptyWrap: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 40, marginTop: 80 },
  emptyText: { fontSize: FONTS.h3, fontWeight: '600', color: COLORS.text, marginTop: 16 },
  emptySubText: { fontSize: FONTS.body, color: COLORS.textSecondary, textAlign: 'center', marginTop: 8, lineHeight: 22 },
});

export default NotificationsScreen;
