import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Alert, ScrollView,
} from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { validatePhone, normalizePhone } from '../../utils/validators';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import apiClient from '../../services/api';

type ForgotPasswordScreenProps = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'ForgotPassword'>;
};

const ForgotPasswordScreen: React.FC<ForgotPasswordScreenProps> = ({ navigation }) => {
  const [phone, setPhone] = useState('');
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  const handleSend = async () => {
    if (!validatePhone(phone)) {
      Alert.alert('Invalid Phone', 'Please enter a valid phone number (+256...)');
      return;
    }

    setLoading(true);
    try {
      await apiClient.post('/auth/resend-otp', { phone: normalizePhone(phone) });
      setSent(true);
    } catch (error: any) {
      const msg =
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        'Failed to send OTP. Please try again.';
      Alert.alert('Error', msg);
    } finally {
      setLoading(false);
    }
  };

  if (sent) {
    return (
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.successIcon}>
          <Text style={styles.successEmoji}>📱</Text>
        </View>
        <Text style={styles.title}>OTP Sent</Text>
        <Text style={styles.successText}>
          A verification code has been sent to{' '}
          <Text style={styles.phoneHighlight}>{phone}</Text>.
        </Text>
        <Text style={styles.instructionText}>
          Share this OTP with your administrator who will reset your password using the code.
        </Text>
        <TouchableOpacity style={styles.button} onPress={() => navigation.navigate('Login')}>
          <Text style={styles.buttonText}>Back to Sign In</Text>
        </TouchableOpacity>
      </ScrollView>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Text style={styles.title}>Forgot Password</Text>
        <Text style={styles.subtitle}>
          Enter your registered phone number. An OTP will be sent to your phone.
        </Text>
      </View>

      <Text style={styles.label}>Registered Phone Number *</Text>
      <TextInput
        style={styles.input}
        placeholder="+256771234567"
        keyboardType="phone-pad"
        value={phone}
        onChangeText={setPhone}
        autoCapitalize="none"
        editable={!loading}
      />

      <TouchableOpacity
        style={[styles.button, loading && styles.buttonDisabled]}
        onPress={handleSend}
        disabled={loading}
      >
        <Text style={styles.buttonText}>
          {loading ? 'Sending...' : 'Send Verification OTP'}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.backBtn} onPress={() => navigation.goBack()}>
        <Text style={styles.backText}>← Back to Sign In</Text>
      </TouchableOpacity>

      {loading && <LoadingSpinner fullScreen />}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  content: { padding: SIZES.padding * 2, paddingBottom: SIZES.padding * 4 },
  header: { marginTop: SIZES.padding * 2, marginBottom: SIZES.padding * 2 },
  title: {
    fontSize: 26,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#666',
    lineHeight: 20,
  },
  label: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginBottom: SIZES.padding / 3,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    marginBottom: SIZES.padding,
    fontSize: 16,
    fontFamily: FONTS.regular,
    backgroundColor: '#fafafa',
  },
  button: {
    height: 50,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: SIZES.padding / 2,
  },
  buttonDisabled: { opacity: 0.7 },
  buttonText: { color: '#fff', fontSize: 16, fontFamily: FONTS.bold },
  backBtn: { alignItems: 'center', marginTop: SIZES.padding * 2 },
  backText: { color: COLORS.primary, fontSize: 14, fontFamily: FONTS.medium },
  // Success state
  successIcon: { alignItems: 'center', marginTop: SIZES.padding * 3 },
  successEmoji: { fontSize: 64 },
  successText: {
    fontSize: 15,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    textAlign: 'center',
    marginTop: SIZES.padding,
    lineHeight: 22,
  },
  phoneHighlight: { fontFamily: FONTS.bold, color: COLORS.primary },
  instructionText: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#666',
    textAlign: 'center',
    marginTop: SIZES.padding,
    lineHeight: 20,
    backgroundColor: '#FEF3C7',
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    marginHorizontal: SIZES.padding,
  },
});

export default ForgotPasswordScreen;
