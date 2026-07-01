import React, {useState} from 'react';
import {View, Text, TextInput, TouchableOpacity, StyleSheet, Alert} from 'react-native';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {RouteProp} from '@react-navigation/native';
import {AuthStackParamList} from '../../navigation/AuthNavigator';
import {validateOTP} from '../../utils/validators';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import apiClient from '../../services/api';

type OTPScreenProps = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'OTP'>;
  route: RouteProp<AuthStackParamList, 'OTP'>;
};

const OTPScreen: React.FC<OTPScreenProps> = ({navigation, route}) => {
  const {phone, userId} = route.params;
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);

  const handleVerify = async () => {
    if (!validateOTP(otp)) {
      Alert.alert('Invalid OTP', 'Please enter a valid 6-digit OTP');
      return;
    }

    setLoading(true);
    try {
      await apiClient.post('/auth/verify-otp', {userId, otp});
      Alert.alert('Success', 'Phone number verified successfully', [
        {text: 'OK', onPress: () => navigation.navigate('Login')},
      ]);
    } catch (error: any) {
      Alert.alert('Verification Failed', error.response?.data?.message || 'Invalid OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    setLoading(true);
    try {
      await apiClient.post('/auth/resend-otp', {phone});
      Alert.alert('Success', 'OTP resent successfully');
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed to resend OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Verify Phone Number</Text>
      <Text style={styles.subtitle}>
        Enter the 6-digit code sent to {phone}
      </Text>

      <TextInput
        style={styles.input}
        placeholder="000000"
        keyboardType="number-pad"
        maxLength={6}
        value={otp}
        onChangeText={setOtp}
        autoFocus
      />

      <TouchableOpacity
        style={styles.button}
        onPress={handleVerify}
        disabled={loading}>
        <Text style={styles.buttonText}>
          {loading ? 'Verifying...' : 'Verify'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity onPress={handleResend} disabled={loading}>
        <Text style={styles.resendText}>Didn't receive code? Resend</Text>
      </TouchableOpacity>

      {loading && <LoadingSpinner fullScreen />}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: SIZES.padding * 2,
  },
  title: {
    fontSize: 28,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginTop: SIZES.padding * 3,
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 16,
    fontFamily: FONTS.regular,
    color: '#666',
    marginBottom: SIZES.padding * 3,
  },
  input: {
    height: 60,
    borderWidth: 2,
    borderColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    marginBottom: SIZES.padding * 2,
    fontSize: 24,
    fontFamily: FONTS.bold,
    textAlign: 'center',
    letterSpacing: 10,
  },
  button: {
    height: 50,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  resendText: {
    textAlign: 'center',
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.primary,
    marginTop: SIZES.padding,
  },
});

export default OTPScreen;
