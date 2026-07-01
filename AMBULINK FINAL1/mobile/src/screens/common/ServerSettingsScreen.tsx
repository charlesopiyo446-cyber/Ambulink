import React, {useState, useEffect} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
  ActivityIndicator,
} from 'react-native';
import {useNavigation} from '@react-navigation/native';
import {
  getServerUrl,
  setCustomServerUrl,
  clearCustomServerUrl,
  SERVER_PRESETS,
} from '../../config/serverConfig';
import {refreshApiBaseUrl} from '../../services/api';
import {COLORS, FONTS, SIZES} from '../../utils/constants';

const ServerSettingsScreen: React.FC = () => {
  const navigation = useNavigation();
  const [customUrl, setCustomUrl] = useState('');
  const [testing, setTesting] = useState(false);
  const [currentUrl, setCurrentUrl] = useState('');

  useEffect(() => {
    const url = getServerUrl();
    setCurrentUrl(url);
    setCustomUrl(url);
  }, []);

  const testConnection = async (url: string): Promise<boolean> => {
    const normalized = url.trim().replace(/\/$/, '');
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const response = await fetch(`${normalized}/health`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timer);
      return response.ok;
    } catch {
      return false;
    }
  };

  const handleTest = async () => {
    if (!customUrl.trim()) {
      Alert.alert('Error', 'Please enter a server URL');
      return;
    }
    setTesting(true);
    const ok = await testConnection(customUrl);
    setTesting(false);
    if (ok) {
      Alert.alert('Connected', `Successfully reached:\n${customUrl}`);
    } else {
      Alert.alert(
        'Unreachable',
        `Could not connect to:\n${customUrl}\n\nCheck that:\n• The server is running\n• The URL is correct\n• Your device can reach it`,
      );
    }
  };

  const handleSave = async () => {
    if (!customUrl.trim()) {
      Alert.alert('Error', 'Please enter a server URL');
      return;
    }
    setTesting(true);
    const normalized = customUrl.trim().replace(/\/$/, '');
    const ok = await testConnection(normalized);
    setTesting(false);

    if (!ok) {
      Alert.alert(
        'Cannot Reach Server',
        `Could not connect to:\n${normalized}\n\nSave anyway?`,
        [
          {text: 'Cancel', style: 'cancel'},
          {
            text: 'Save Anyway',
            onPress: async () => {
              await setCustomServerUrl(normalized);
              refreshApiBaseUrl(normalized);
              setCurrentUrl(normalized);
              Alert.alert('Saved', 'Server URL saved. Restart the app if you have issues.');
            },
          },
        ],
      );
      return;
    }

    await setCustomServerUrl(normalized);
    refreshApiBaseUrl(normalized);
    setCurrentUrl(normalized);
    Alert.alert('Saved', 'Server URL updated successfully.');
  };

  const handleReset = () => {
    Alert.alert(
      'Reset to Auto-detect',
      'Remove your pinned URL and let the app detect the server automatically?',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Reset',
          onPress: async () => {
            await clearCustomServerUrl();
            setCustomUrl('');
            setCurrentUrl('(auto-detect on next start)');
            Alert.alert('Reset', 'URL cleared. The app will auto-detect the server next time.');
          },
        },
      ],
    );
  };

  const handlePreset = (url: string) => {
    setCustomUrl(url);
  };

  return (
    <ScrollView style={styles.container} keyboardShouldPersistTaps="handled">
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Current Server</Text>
        <View style={styles.currentUrlBox}>
          <Text style={styles.currentUrlText}>{currentUrl || '(not set)'}</Text>
        </View>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Quick Presets</Text>
        <Text style={styles.sectionHint}>
          Tap a preset to fill the URL, then Test and Save.
        </Text>
        {SERVER_PRESETS.map(preset => (
          <TouchableOpacity
            key={preset.url}
            style={styles.presetCard}
            onPress={() => handlePreset(preset.url)}
            activeOpacity={0.7}>
            <Text style={styles.presetLabel}>{preset.label}</Text>
            <Text style={styles.presetUrl}>{preset.url}</Text>
            <Text style={styles.presetDesc}>{preset.description}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Custom URL</Text>
        <TextInput
          style={styles.input}
          value={customUrl}
          onChangeText={setCustomUrl}
          placeholder="http://192.168.1.x:3000"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Text style={styles.inputHint}>
          Format: http://IP:3000 or https://domain.com{'\n'}
          Do NOT include /api/v1 — that is added automatically.
        </Text>

        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.button, styles.buttonOutline]}
            onPress={handleTest}
            disabled={testing}>
            {testing ? (
              <ActivityIndicator size="small" color={COLORS.primary} />
            ) : (
              <Text style={styles.buttonOutlineText}>Test</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.button, styles.buttonPrimary]}
            onPress={handleSave}
            disabled={testing}>
            <Text style={styles.buttonPrimaryText}>Save</Text>
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.resetButton} onPress={handleReset}>
          <Text style={styles.resetText}>Reset to Auto-detect</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>USB Connection Guide</Text>
        <View style={styles.guideBox}>
          <Text style={styles.guideStep}>1. Connect your Android phone via USB</Text>
          <Text style={styles.guideStep}>2. Enable USB Debugging on your phone</Text>
          <Text style={styles.guideCode}>adb reverse tcp:3000 tcp:3000</Text>
          <Text style={styles.guideStep}>3. Run the command above on your PC</Text>
          <Text style={styles.guideStep}>4. Select "USB / ADB Forward" preset above</Text>
          <Text style={styles.guideStep}>5. Tap Test → Save</Text>
        </View>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  section: {
    backgroundColor: '#fff',
    marginTop: SIZES.padding,
    marginHorizontal: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding * 1.25,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: SIZES.padding * 0.75,
  },
  sectionHint: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: SIZES.padding * 0.75,
  },
  currentUrlBox: {
    backgroundColor: COLORS.background,
    borderRadius: SIZES.borderRadius / 2,
    padding: SIZES.padding,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  currentUrlText: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  presetCard: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginBottom: SIZES.padding * 0.5,
  },
  presetLabel: {
    fontSize: 14,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 2,
  },
  presetUrl: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.primary,
    marginBottom: 2,
  },
  presetDesc: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    fontSize: 15,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    backgroundColor: COLORS.background,
  },
  inputHint: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 6,
    marginBottom: SIZES.padding,
    lineHeight: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: SIZES.padding,
  },
  button: {
    flex: 1,
    height: 46,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
  },
  buttonOutline: {
    borderWidth: 2,
    borderColor: COLORS.primary,
  },
  buttonOutlineText: {
    color: COLORS.primary,
    fontSize: 15,
    fontFamily: FONTS.bold,
  },
  buttonPrimary: {
    backgroundColor: COLORS.primary,
  },
  buttonPrimaryText: {
    color: '#fff',
    fontSize: 15,
    fontFamily: FONTS.bold,
  },
  resetButton: {
    marginTop: SIZES.padding,
    alignItems: 'center',
    padding: SIZES.padding * 0.5,
  },
  resetText: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
    textDecorationLine: 'underline',
  },
  guideBox: {
    backgroundColor: '#1a1a2e',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    gap: 6,
  },
  guideStep: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#e0e0e0',
    lineHeight: 20,
  },
  guideCode: {
    fontSize: 13,
    fontFamily: 'monospace',
    color: '#4ade80',
    backgroundColor: '#0f0f1a',
    padding: 8,
    borderRadius: 4,
    marginVertical: 4,
  },
});

export default ServerSettingsScreen;
