import React from 'react';
import { View, Text, FlatList, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useNavigation, RouteProp, useRoute } from '@react-navigation/native';
import { useGetAvailableDriversQuery, useAcceptRequestMutation } from '../../redux/api/endpoints';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import EmptyState from '../../components/EmptyState';

type RouteParams = {
  AssignDriver: {
    requestId: number;
  };
};

const AssignDriverScreen: React.FC = () => {
  const navigation = useNavigation();
  const route = useRoute<RouteProp<RouteParams, 'AssignDriver'>>();
  const { requestId } = route.params;

  const { data, isLoading } = useGetAvailableDriversQuery(undefined);
  const [acceptRequest] = useAcceptRequestMutation();

  const handleSelect = async (driverId: number, ambulanceId: number) => {
    try {
      await acceptRequest({ requestId, driver_id: driverId, ambulance_id: ambulanceId }).unwrap();
      Alert.alert('Success', 'Driver assigned successfully', [
        { text: 'OK', onPress: () => navigation.goBack() },
      ]);
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to assign driver');
    }
  };

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  const drivers = data?.data || [];

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Select Driver</Text>

      <FlatList
        data={drivers}
        keyExtractor={(item) => item.ambulance_id.toString()}
        renderItem={({ item }) => (
          <TouchableOpacity
            style={styles.driverCard}
            onPress={() => handleSelect(item.driver_id, item.ambulance_id)}
          >
            <View>
              <Text style={styles.driverName}>{item.driver_name}</Text>
              <Text style={styles.ambulance}>{item.plate_number}</Text>
            </View>
            <Text style={styles.selectText}>Select</Text>
          </TouchableOpacity>
        )}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <EmptyState
            icon="account-off"
            title="No Available Drivers"
            message="All drivers are currently busy"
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
  title: {
    fontSize: 24,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    padding: SIZES.padding * 2,
  },
  list: {
    padding: SIZES.padding,
  },
  driverCard: {
    backgroundColor: '#fff',
    padding: SIZES.padding * 1.5,
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    elevation: 2,
  },
  driverName: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  ambulance: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 4,
  },
  selectText: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
  },
});

export default AssignDriverScreen;
