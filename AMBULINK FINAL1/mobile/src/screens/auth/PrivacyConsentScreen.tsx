import React, {useState} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Alert,
} from 'react-native';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {AuthStackParamList} from '../../navigation/AuthNavigator';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import apiClient from '../../services/api';

type PrivacyConsentScreenProps = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'PrivacyConsent'>;
};

const PrivacyConsentScreen: React.FC<PrivacyConsentScreenProps> = ({
  navigation,
}) => {
  const [loading, setLoading] = useState(false);

  const handleAccept = async () => {
    setLoading(true);
    try {
      await apiClient.post('/users/me/privacy-consent', {
        privacy_consent: true,
      });
      Alert.alert('Success', 'Privacy consent recorded', [
        {text: 'OK', onPress: () => navigation.navigate('Login')},
      ]);
    } catch (error: any) {
      Alert.alert('Error', error.response?.data?.message || 'Failed to record consent');
    } finally {
      setLoading(false);
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView style={styles.content}>
        <Text style={styles.title}>Privacy & Data Protection</Text>
        <Text style={styles.subtitle}>
          AMBULINK Data Protection Act 2019 Compliance
        </Text>

        <Text style={styles.sectionTitle}>Data We Collect:</Text>
        <Text style={styles.text}>
          • Personal information (name, phone number){'\n'}
          • Location data (GPS coordinates during emergency requests){'\n'}
          • Emergency request history{'\n'}
          • Device information
        </Text>

        <Text style={styles.sectionTitle}>How We Use Your Data:</Text>
        <Text style={styles.text}>
          • Dispatch ambulances to your location{'\n'}
          • Track emergency response times{'\n'}
          • Improve service quality{'\n'}
          • Comply with legal requirements
        </Text>

        <Text style={styles.sectionTitle}>Your Rights:</Text>
        <Text style={styles.text}>
          • Access your personal data{'\n'}
          • Request data correction or deletion{'\n'}
          • Withdraw consent at any time{'\n'}
          • File complaints with the Data Protection Officer
        </Text>

        <Text style={styles.sectionTitle}>Data Security:</Text>
        <Text style={styles.text}>
          All data is encrypted and stored securely. We never share your
          personal information with third parties without your consent.
        </Text>
      </ScrollView>

      <View style={styles.buttonContainer}>
        <TouchableOpacity
          style={styles.acceptButton}
          onPress={handleAccept}
          disabled={loading}>
          <Text style={styles.acceptButtonText}>
            {loading ? 'Processing...' : 'I Accept'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.declineButton}
          onPress={() => navigation.goBack()}>
          <Text style={styles.declineButtonText}>Decline</Text>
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
  },
  content: {
    flex: 1,
    padding: SIZES.padding * 2,
  },
  title: {
    fontSize: 24,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: SIZES.padding * 2,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginTop: SIZES.padding,
    marginBottom: SIZES.padding / 2,
  },
  text: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    lineHeight: 22,
  },
  buttonContainer: {
    padding: SIZES.padding * 2,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  acceptButton: {
    height: 50,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  acceptButtonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  declineButton: {
    height: 50,
    backgroundColor: 'transparent',
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
  },
  declineButtonText: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontFamily: FONTS.medium,
  },
});

export default PrivacyConsentScreen;
