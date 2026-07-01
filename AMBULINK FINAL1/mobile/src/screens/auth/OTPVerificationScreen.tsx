import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, Alert } from 'react-native';
import { useDispatch } from 'react-redux';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RouteProp } from '@react-navigation/native';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { verifyOTPThunk, resendOTPThunk } from '../../redux/slices/authSlice';
import { AppDispatch } from '../../redux/store';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';

type OTPVerificationScreenProps = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'OTPVerification'>;
  route: RouteProp<AuthStackParamList, 'OTPVerification'>;
};

const OTPVerificationScreen: React.FC<OTPVerificationScreenProps> = ({ navigation, route }) => {
  const dispatch = useDispatch<AppDispatch>();
  const { phone } = route.params;
  const [otp, setOtp] = useState('');
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(60);
  const [canResend, setCanResend] = useState(false);

  useEffect(() => {
    if (countdown > 0) {
      const timer = setTimeout(() => setCountdown(countdown - 1), 1000);
      return () => clearTimeout(timer);
    } else {
      setCanResend(true);
    }
  }, [countdown]);

  const handleVerify = async () => {
    if (otp.length !== 6) {
      Alert.alert('Invalid OTP', 'Please enter the 6-digit code');
      return;
    }

    setLoading(true);
    try {
      await dispatch(verifyOTPThunk({ phone, otp })).unwrap();
    } catch (error: any) {
      Alert.alert('Verification Failed', error.message || 'Invalid OTP code');
    } finally {
      setLoading(false);
    }
  };

  const handleResend = async () => {
    if (!canResend) return;

    setLoading(true);
    try {
      await dispatch(resendOTPThunk({ phone })).unwrap();
      setCountdown(60);
      setCanResend(false);
      Alert.alert('Success', 'OTP code has been resent');
    } catch (error: any) {
      Alert.alert('Resend Failed', error.message || 'Unable to resend OTP');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Verify Your Phone</Text>
      <Text style={styles.subtitle}>
        Enter the 6-digit code sent to {phone}
      </Text>

      <View style={styles.form}>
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
          disabled={loading || otp.length !== 6}
        >
          <Text style={styles.buttonText}>
            {loading ? 'Verifying...' : 'Verify'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          onPress={handleResend}
          disabled={!canResend || loading}
        >
          <Text style={[styles.resendText, !canResend && styles.resendTextDisabled]}>
            {canResend ? 'Resend OTP' : `Resend in ${countdown}s`}
          </Text>
        </TouchableOpacity>
      </View>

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
    marginBottom: SIZES.padding * 2,
  },
  form: {
    marginTop: SIZES.padding * 2,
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
  resendTextDisabled: {
    color: '#999',
  },
});

export default OTPVerificationScreen;
