import React from 'react';
import { View, Text, FlatList, StyleSheet, TouchableOpacity } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useListDriversQuery } from '../../redux/api/endpoints';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

const DriverListScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { data, isLoading, refetch } = useListDriversQuery({});

  if (isLoading && !data) {
    return <LoadingSpinner fullScreen />;
  }

  const drivers = data?.data?.users || data?.data || [];

  return (
    <View style={styles.container}>
      <FlatList
        data={drivers}
        keyExtractor={(item) => (item.id || item.user_id).toString()}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.card}
            activeOpacity={0.85}
            onPress={() => navigation.navigate('DriverDetail', { driverId: item.id ?? item.user_id, driver: item })}
          >
            <View style={styles.avatarWrap}>
              <Icon name="account" size={28} color={COLORS.primary} />
            </View>
            <View style={styles.info}>
              <Text style={styles.name}>{item.full_name}</Text>
              <View style={styles.row}>
                <Icon name="phone" size={14} color={COLORS.textSecondary} />
                <Text style={styles.phone}>{item.phone}</Text>
              </View>
              {item.ambulance_plate ? (
                <View style={styles.row}>
                  <Icon name="ambulance" size={14} color={COLORS.primary} />
                  <Text style={styles.ambulance}>{item.ambulance_plate}</Text>
                </View>
              ) : (
                <View style={styles.row}>
                  <Icon name="ambulance" size={14} color={COLORS.textSecondary} />
                  <Text style={styles.noVehicle}>No vehicle assigned</Text>
                </View>
              )}
            </View>
            <View style={styles.statusDot}>
              <Icon
                name="circle"
                size={12}
                color={item.is_available ? COLORS.success : COLORS.textSecondary}
              />
              <Text style={[styles.statusText, { color: item.is_available ? COLORS.success : COLORS.textSecondary }]}>
                {item.is_available ? 'Online' : 'Offline'}
              </Text>
            </View>
            <Icon name="chevron-right" size={22} color={COLORS.textSecondary} />
          </TouchableOpacity>
        )}
        contentContainerStyle={styles.list}
        onRefresh={refetch}
        refreshing={isLoading}
        ListEmptyComponent={
          <EmptyState
            icon="account-off"
            title="No Drivers"
            message="No drivers found in your tenant"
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
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
    flexDirection: 'row',
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 3,
  },
  avatarWrap: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: `${COLORS.primary}15`,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SIZES.padding,
  },
  info: {
    flex: 1,
    gap: 4,
  },
  name: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  phone: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  ambulance: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.primary,
  },
  noVehicle: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    fontStyle: 'italic',
  },
  statusDot: {
    alignItems: 'center',
    gap: 3,
  },
  statusText: {
    fontSize: 11,
    fontFamily: FONTS.medium,
  },
});

export default DriverListScreen;
