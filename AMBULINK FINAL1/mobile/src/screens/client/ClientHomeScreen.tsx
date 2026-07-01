import React, {useState} from 'react';
import {View, Text, TouchableOpacity, StyleSheet, Alert} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {useCreateEmergencyRequestMutation} from '../../redux/api/endpoints';
import useLocation from '../../hooks/useLocation';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import SOSButton from '../../components/SOSButton';

const ClientHomeScreen: React.FC = () => {
  const navigation = useNavigation();
  const {location, requestLocation} = useLocation();
  const [createEmergencyRequest, {isLoading}] = useCreateEmergencyRequestMutation();
  const [sosPressed, setSosPressed] = useState(false);

  const handleSOSPress = async () => {
    if (!location) {
      Alert.alert('Location Required', 'Getting your location...', [
        {text: 'OK', onPress: () => requestLocation()},
      ]);
      return;
    }

    setSosPressed(true);
    try {
      const response = await createEmergencyRequest({
        scene_lat: location.lat,
        scene_lng: location.lng,
        scene_accuracy_m: location.accuracy,
        emergency_type: 'general',
        ambulances_needed: 1,
      }).unwrap();

      (navigation as any).navigate('RequestTracking', {requestId: response.data?.requestId ?? response.data?.id});
    } catch (error: any) {
      Alert.alert('Error', error.message || 'Failed to send SOS');
    } finally {
      setSosPressed(false);
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>AMBULINK</Text>
        <Text style={styles.subtitle}>Emergency Medical Services</Text>
      </View>

      <View style={styles.content}>
        <SOSButton onPress={handleSOSPress} disabled={isLoading || sosPressed} />

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => (navigation as any).navigate('Booking')}>
            <Icon name="calendar-clock" size={32} color={COLORS.primary} />
            <Text style={styles.actionText}>Book Ambulance</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.actionButton}
            onPress={() => (navigation as any).navigate('RequestHistory')}>
            <Icon name="history" size={32} color={COLORS.primary} />
            <Text style={styles.actionText}>Request History</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.infoCard}>
          <Icon name="information" size={24} color={COLORS.primary} />
          <Text style={styles.infoText}>
            Press and hold the Get Ambulance button for emergency assistance
          </Text>
        </View>
      </View>

      {isLoading && <LoadingSpinner fullScreen />}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    backgroundColor: COLORS.primary,
    padding: SIZES.padding * 3,
    alignItems: 'center',
  },
  title: {
    fontSize: 32,
    fontFamily: FONTS.bold,
    color: '#fff',
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#fff',
    opacity: 0.9,
  },
  content: {
    flex: 1,
    padding: SIZES.padding * 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  actions: {
    flexDirection: 'row',
    marginTop: SIZES.padding * 3,
    gap: SIZES.padding * 2,
  },
  actionButton: {
    backgroundColor: '#fff',
    padding: SIZES.padding * 2,
    borderRadius: SIZES.borderRadius,
    alignItems: 'center',
    width: 140,
    elevation: 2,
  },
  actionText: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginTop: SIZES.padding,
    textAlign: 'center',
  },
  infoCard: {
    flexDirection: 'row',
    backgroundColor: `${COLORS.primary}20`,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    marginTop: SIZES.padding * 3,
    alignItems: 'center',
    gap: SIZES.padding,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.text,
  },
});

export default ClientHomeScreen;
