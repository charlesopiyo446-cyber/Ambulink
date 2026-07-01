import React, { useState, useEffect, useRef } from 'react';
import {
  View, Text, TextInput, TouchableOpacity,
  StyleSheet, Alert, ActivityIndicator,
} from 'react-native';
import { useDispatch } from 'react-redux';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { loginThunk } from '../../redux/slices/authSlice';
import { AppDispatch } from '../../redux/store';
import { validatePhone, normalizePhone } from '../../utils/validators';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import {
  initServerUrl,
  isServerUrlReady,
  getServerUrl,
  retryServerDetection,
} from '../../config/serverConfig';
import apiClient from '../../services/api';

type LoginScreenProps = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'Login'>;
};

type ServerStatus = 'detecting' | 'connected' | 'failed';

const LoginScreen: React.FC<LoginScreenProps> = ({ navigation }) => {
  const dispatch = useDispatch<AppDispatch>();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [serverStatus, setServerStatus] = useState<ServerStatus>(
    isServerUrlReady() ? 'connected' : 'detecting',
  );
  const [serverUrl, setServerUrl] = useState(isServerUrlReady() ? getServerUrl() : '');
  const detectionRef = useRef(false);

  // Kick off (or await) server detection the moment this screen mounts
  useEffect(() => {
    if (isServerUrlReady()) return; // already done from WelcomeScreen

    if (detectionRef.current) return;
    detectionRef.current = true;

    initServerUrl()
      .then(url => {
        // Sync the API client's baseURL to the detected server
        apiClient.defaults.baseURL = `${url}/api/v1`;
        setServerUrl(url);
        setServerStatus('connected');
      })
      .catch(() => setServerStatus('failed'));
  }, []);

  const handleRetryDetection = () => {
    setServerStatus('detecting');
    setServerUrl('');
    retryServerDetection()
      .then(url => {
        apiClient.defaults.baseURL = `${url}/api/v1`;
        setServerUrl(url);
        setServerStatus('connected');
      })
      .catch(() => setServerStatus('failed'));
  };

  const handleLogin = async () => {
    if (!validatePhone(phone)) {
      Alert.alert('Invalid Phone', 'Please enter a valid Uganda phone number (+256...)');
      return;
    }
    if (!password) {
      Alert.alert('Invalid Password', 'Please enter your password');
      return;
    }

    // If server detection is still running, wait up to 8 s before giving up
    if (serverStatus === 'detecting') {
      setLoading(true);
      try {
        const url = await Promise.race([
          initServerUrl(),
          new Promise<string>((_, reject) =>
            setTimeout(() => reject(new Error('timeout')), 8000),
          ),
        ]);
        apiClient.defaults.baseURL = `${url}/api/v1`;
        setServerUrl(url);
        setServerStatus('connected');
      } catch {
        setLoading(false);
        Alert.alert(
          'Cannot Reach Server',
          'The app cannot find the AMBULINK backend.\n\n' +
          'Make sure your phone and the server PC are on the same WiFi, ' +
          'or tap ⚙ on the Welcome screen to set the server address manually.',
          [{ text: 'OK' }],
        );
        return;
      }
    }

    setLoading(true);
    try {
      await dispatch(loginThunk({ phone: normalizePhone(phone), password })).unwrap();
    } catch (error: any) {
      const msg = error?.message || String(error) || 'Login failed';
      // Give a clearer error if it looks like a network problem
      if (msg.toLowerCase().includes('network') || msg.toLowerCase().includes('timeout') || msg.toLowerCase().includes('econnrefused')) {
        Alert.alert(
          'Connection Error',
          'Cannot reach the server. Make sure:\n' +
          '• Your phone is on the same WiFi as the backend PC\n' +
          `• Server: ${getServerUrl()}\n\n` +
          'Tap ⚙ on the Welcome screen to change the server address.',
        );
      } else {
        Alert.alert('Login Failed', msg);
      }
    } finally {
      setLoading(false);
    }
  };

  // Server status indicator bar
  const renderServerStatus = () => {
    if (serverStatus === 'detecting') {
      return (
        <View style={[styles.statusBar, styles.statusDetecting]}>
          <ActivityIndicator size="small" color="#fff" style={{ marginRight: 8 }} />
          <Text style={styles.statusText}>Connecting to server…</Text>
        </View>
      );
    }
    if (serverStatus === 'failed') {
      return (
        <TouchableOpacity style={[styles.statusBar, styles.statusFailed]} onPress={handleRetryDetection}>
          <Text style={styles.statusText}>⚠ Server not found — tap to retry</Text>
        </TouchableOpacity>
      );
    }
    // connected — show the IP so the user can confirm it's the right server
    const displayUrl = serverUrl.replace('http://', '').replace(':3000', '');
    return (
      <View style={[styles.statusBar, styles.statusConnected]}>
        <Text style={styles.statusText}>✓ Connected · {displayUrl}</Text>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Welcome Back</Text>
      <Text style={styles.subtitle}>Sign in to continue</Text>

      {renderServerStatus()}

      <View style={styles.form}>
        <TextInput
          style={styles.input}
          placeholder="Phone Number (+256...)"
          keyboardType="phone-pad"
          value={phone}
          onChangeText={setPhone}
          autoCapitalize="none"
          editable={!loading}
        />

        <View style={styles.passwordRow}>
          <TextInput
            style={styles.passwordInput}
            placeholder="Password"
            secureTextEntry={!showPassword}
            value={password}
            onChangeText={setPassword}
            autoCapitalize="none"
            autoCorrect={false}
            editable={!loading}
          />
          <TouchableOpacity
            style={styles.eyeButton}
            onPress={() => setShowPassword(s => !s)}
            disabled={loading}
          >
            <Text style={styles.eyeIcon}>{showPassword ? '🙈' : '👁'}</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity onPress={() => navigation.navigate('ForgotPassword')}>
          <Text style={styles.forgotPassword}>Forgot Password?</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.button, loading && styles.buttonDisabled]}
          onPress={handleLogin}
          disabled={loading}
        >
          <Text style={styles.buttonText}>
            {loading ? 'Signing In…' : 'Sign In'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => navigation.navigate('Register')}>
          <Text style={styles.registerText}>
            Don't have an account?{' '}
            <Text style={styles.registerLink}>Sign Up</Text>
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
    marginBottom: SIZES.padding,
  },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
  },
  statusDetecting: { backgroundColor: COLORS.secondary },
  statusConnected: { backgroundColor: COLORS.success },
  statusFailed: { backgroundColor: COLORS.danger },
  statusText: {
    color: '#fff',
    fontSize: 13,
    fontFamily: FONTS.medium,
  },
  form: {
    marginTop: SIZES.padding / 2,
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
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 50,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: SIZES.borderRadius,
    marginBottom: SIZES.padding,
  },
  passwordInput: {
    flex: 1,
    height: '100%',
    paddingHorizontal: SIZES.padding,
    fontSize: 16,
    fontFamily: FONTS.regular,
  },
  eyeButton: {
    paddingHorizontal: SIZES.padding,
    height: '100%',
    justifyContent: 'center',
  },
  eyeIcon: {
    fontSize: 20,
  },
  forgotPassword: {
    color: COLORS.primary,
    fontSize: 14,
    fontFamily: FONTS.medium,
    textAlign: 'right',
    marginBottom: SIZES.padding * 2,
  },
  button: {
    height: 50,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  buttonDisabled: {
    opacity: 0.7,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  registerText: {
    textAlign: 'center',
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#666',
    marginTop: SIZES.padding,
  },
  registerLink: {
    color: COLORS.primary,
    fontFamily: FONTS.bold,
  },
});

export default LoginScreen;
