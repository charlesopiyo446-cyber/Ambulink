import React, { useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { AuthStackParamList } from '../../navigation/AuthNavigator';
import { COLORS, FONTS, SIZES } from '../../utils/constants';
import { initServerUrl, getServerUrl, isServerUrlReady } from '../../config/serverConfig';
import apiClient from '../../services/api';

type WelcomeScreenProps = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'Welcome'>;
};

type DetectState = 'detecting' | 'connected' | 'failed';

const WelcomeScreen: React.FC<WelcomeScreenProps> = ({ navigation }) => {
  const [detectState, setDetectState] = useState<DetectState>(
    isServerUrlReady() ? 'connected' : 'detecting',
  );
  const [detectedUrl, setDetectedUrl] = useState(isServerUrlReady() ? getServerUrl() : '');

  // Start server detection as soon as the welcome screen appears so the
  // LoginScreen has a working baseURL by the time the user taps Sign In.
  useEffect(() => {
    if (isServerUrlReady()) return;

    initServerUrl()
      .then(url => {
        apiClient.defaults.baseURL = `${url}/api/v1`;
        setDetectedUrl(url);
        setDetectState('connected');
      })
      .catch(() => setDetectState('failed'));
  }, []);

  const shortUrl = detectedUrl
    ? detectedUrl.replace('http://', '').replace(':3000', '')
    : '';

  return (
    <View style={styles.container}>
      {/* Server settings gear */}
      <TouchableOpacity
        style={styles.settingsButton}
        onPress={() => navigation.navigate('ServerSettings')}
        hitSlop={{ top: 10, right: 10, bottom: 10, left: 10 }}>
        <Text style={styles.settingsIcon}>⚙</Text>
      </TouchableOpacity>

      <View style={styles.content}>
        <Text style={styles.logo}>🚑</Text>
        <Text style={styles.title}>AMBULINK</Text>
        <Text style={styles.subtitle}>Emergency Ambulance Dispatch System</Text>
        <Text style={styles.description}>
          Fast, reliable emergency medical transport when you need it most
        </Text>

        {/* Server connection status indicator */}
        {detectState === 'detecting' && (
          <View style={styles.statusRow}>
            <ActivityIndicator size="small" color={COLORS.secondary} />
            <Text style={[styles.statusText, { color: COLORS.secondary }]}>
              {'  '}Connecting to server…
            </Text>
          </View>
        )}
        {detectState === 'connected' && (
          <View style={styles.statusRow}>
            <Text style={[styles.statusText, { color: COLORS.success }]}>
              ✓ Connected to {shortUrl}
            </Text>
          </View>
        )}
        {detectState === 'failed' && (
          <View style={styles.statusRow}>
            <Text style={[styles.statusText, { color: COLORS.danger }]}>
              ⚠ Server not found — tap ⚙ to set address
            </Text>
          </View>
        )}
      </View>

      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => navigation.navigate('Login')}>
          <Text style={styles.primaryButtonText}>Sign In</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondaryButton}
          onPress={() => navigation.navigate('Register')}>
          <Text style={styles.secondaryButtonText}>Create Account</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
    padding: SIZES.padding * 2,
  },
  settingsButton: {
    position: 'absolute',
    top: SIZES.padding * 2,
    right: SIZES.padding * 2,
    zIndex: 10,
    padding: 6,
  },
  settingsIcon: {
    fontSize: 24,
    color: COLORS.textSecondary,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    fontSize: 80,
    marginBottom: SIZES.padding,
  },
  title: {
    fontSize: 32,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 16,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
    marginBottom: SIZES.padding * 2,
    textAlign: 'center',
  },
  description: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingHorizontal: SIZES.padding * 2,
    marginBottom: SIZES.padding,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: SIZES.padding,
    paddingHorizontal: SIZES.padding,
  },
  statusText: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    textAlign: 'center',
  },
  buttonContainer: {
    marginBottom: SIZES.padding * 2,
  },
  primaryButton: {
    height: 50,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  secondaryButton: {
    height: 50,
    backgroundColor: 'transparent',
    borderWidth: 2,
    borderColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: COLORS.primary,
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
});

export default WelcomeScreen;
