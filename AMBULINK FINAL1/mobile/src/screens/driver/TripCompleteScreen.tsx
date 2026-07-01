import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ScrollView } from 'react-native';
import { useNavigation, RouteProp, useRoute } from '@react-navigation/native';
import { useDispatch } from 'react-redux';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useUpdateDriverStatusMutation } from '../../redux/api/endpoints';
import { setActiveAssignment, setAvailability, endTripGpsThunk } from '../../redux/slices/driverSlice';
import { AppDispatch, RootState } from '../../redux/store';
import { useSelector } from 'react-redux';
import gpsService from '../../services/gpsService';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';

type RouteParams = {
  TripComplete: {
    requestId: number;
  };
};

const TripCompleteScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'TripComplete'>>();
  const { requestId } = route.params;

  const deployment = useSelector((state: RootState) => state.driver.deployment);
  const [updateStatus] = useUpdateDriverStatusMutation();
  const [vehicleIssue, setVehicleIssue] = useState('');
  const [loading, setLoading] = useState(false);

  const handleComplete = async () => {
    setLoading(true);
    try {
      await updateStatus({
        requestId,
        status: 'completed',
        vehicleIssues: vehicleIssue || undefined,
      }).unwrap();

      // If still deployed, return to 5-min deployment GPS; otherwise stop tracking
      await dispatch(endTripGpsThunk(deployment)).unwrap().catch(() => gpsService.stopTracking());
      dispatch(setActiveAssignment(null));
      dispatch(setAvailability(true));

      Alert.alert(
        'Trip Completed',
        'Great job! The trip has been marked as completed.',
        [{ text: 'Back to Home', onPress: () => navigation.navigate('DriverHome') }]
      );
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to complete trip');
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <View style={styles.iconWrap}>
          <Icon name="check-circle" size={64} color={COLORS.success} />
        </View>
        <Text style={styles.title}>Trip Completed!</Text>
        <Text style={styles.subtitle}>Please submit your trip report below</Text>
      </View>

      <View style={styles.form}>
        <Text style={styles.label}>Vehicle Issue Report</Text>
        <Text style={styles.hint}>Optional — report any mechanical or equipment issues</Text>
        <TextInput
          style={styles.input}
          value={vehicleIssue}
          onChangeText={setVehicleIssue}
          placeholder="Describe any vehicle issues encountered..."
          multiline
          numberOfLines={4}
          textAlignVertical="top"
          placeholderTextColor={COLORS.textSecondary}
        />

        <TouchableOpacity
          style={[styles.button, loading && styles.disabled]}
          onPress={handleComplete}
          disabled={loading}
          activeOpacity={0.85}
        >
          <Icon name="check" size={22} color="#fff" />
          <Text style={styles.buttonText}>
            {loading ? 'Submitting...' : 'Confirm Trip Completion'}
          </Text>
        </TouchableOpacity>
      </View>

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
    paddingBottom: SIZES.padding * 3,
  },
  header: {
    alignItems: 'center',
    paddingVertical: SIZES.padding * 3,
    paddingHorizontal: SIZES.padding * 2,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  iconWrap: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: `${COLORS.success}15`,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  title: {
    fontSize: 26,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  form: {
    padding: SIZES.padding * 1.5,
  },
  label: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 4,
  },
  hint: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: SIZES.padding,
  },
  input: {
    height: 120,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    fontSize: 15,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    backgroundColor: '#fff',
    marginBottom: SIZES.padding * 1.5,
  },
  button: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 56,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    elevation: 2,
    gap: SIZES.padding / 2,
  },
  disabled: {
    opacity: 0.6,
  },
  buttonText: {
    fontSize: 17,
    fontFamily: FONTS.bold,
    color: '#fff',
  },
});

export default TripCompleteScreen;
