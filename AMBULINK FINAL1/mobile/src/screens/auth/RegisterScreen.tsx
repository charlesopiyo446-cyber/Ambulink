import React, {useState} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
} from 'react-native';
import {NativeStackNavigationProp} from '@react-navigation/native-stack';
import {AuthStackParamList} from '../../navigation/AuthNavigator';
import {validatePhone, normalizePhone, validatePassword} from '../../utils/validators';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import LoadingSpinner from '../../components/LoadingSpinner';
import apiClient from '../../services/api';

type RegisterScreenProps = {
  navigation: NativeStackNavigationProp<AuthStackParamList, 'Register'>;
};

const SEX_OPTIONS: {label: string; value: string}[] = [
  {label: 'Male', value: 'male'},
  {label: 'Female', value: 'female'},
  {label: 'Other', value: 'other'},
];

const BLOOD_GROUPS = ['A+','A-','B+','B-','AB+','AB-','O+','O-'];

const RegisterScreen: React.FC<RegisterScreenProps> = ({navigation}) => {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');
  const [location, setLocation] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chronicConditions, setChronicConditions] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const handleRegister = async () => {
    if (!fullName.trim()) {
      Alert.alert('Required', 'Please enter your full name');
      return;
    }

    if (!validatePhone(phone)) {
      Alert.alert('Invalid Phone', 'Please enter a valid phone number (+256...)');
      return;
    }

    if (!age || isNaN(Number(age)) || Number(age) < 1 || Number(age) > 120) {
      Alert.alert('Required', 'Please enter a valid age (1-120)');
      return;
    }

    if (!sex) {
      Alert.alert('Required', 'Please select your sex');
      return;
    }

    if (!location.trim()) {
      Alert.alert('Required', 'Please enter your location/address');
      return;
    }

    const passwordValidation = validatePassword(password);
    if (!passwordValidation.isValid) {
      Alert.alert('Invalid Password', passwordValidation.message);
      return;
    }

    if (password !== confirmPassword) {
      Alert.alert('Password Mismatch', 'Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      const payload: any = {
        fullName,
        phone: normalizePhone(phone),
        age: parseInt(age),
        sex,
        location,
        password,
        role: 'client',
        privacyConsent: 'true',
      };

      if (nationalId.trim()) payload.nationalId = nationalId.trim();
      if (bloodGroup) payload.bloodGroup = bloodGroup;
      if (allergies.trim()) payload.allergies = allergies.trim();
      if (chronicConditions.trim()) payload.chronicConditions = chronicConditions.trim();
      if (emergencyContactName.trim()) payload.emergencyContactName = emergencyContactName.trim();
      if (emergencyContactPhone.trim()) payload.emergencyContactPhone = emergencyContactPhone.trim();

      const response = await apiClient.post('/auth/register', payload);
      const data = response.data?.data;
      const userId = data?.userId;
      // Backend tells us whether OTP verification is required. When it isn't
      // (auto-verified registration), go straight to Login — no token needed.
      const otpRequired = data?.otpRequired !== false;

      if (otpRequired) {
        Alert.alert(
          'Success',
          'Registration successful. Please verify your phone number.',
          [{text: 'OK', onPress: () => navigation.navigate('OTP', {phone, userId})}],
        );
      } else {
        Alert.alert(
          'Success',
          'Registration successful. You can now log in.',
          [{text: 'OK', onPress: () => navigation.navigate('Login')}],
        );
      }
    } catch (error: any) {
      const msg =
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        'Please try again';
      Alert.alert('Registration Failed', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.contentContainer}>
      <Text style={styles.title}>Create Account</Text>
      <Text style={styles.subtitle}>Register to request ambulance services</Text>

      <View style={styles.form}>
        {/* Full Name - mandatory */}
        <Text style={styles.label}>Full Name *</Text>
        <TextInput
          style={styles.input}
          placeholder="Enter your full name"
          value={fullName}
          onChangeText={setFullName}
          autoCapitalize="words"
        />

        {/* Phone - mandatory */}
        <Text style={styles.label}>Phone Number *</Text>
        <TextInput
          style={styles.input}
          placeholder="+256771234567"
          keyboardType="phone-pad"
          value={phone}
          onChangeText={setPhone}
          autoCapitalize="none"
        />

        {/* Age - mandatory */}
        <Text style={styles.label}>Age *</Text>
        <TextInput
          style={styles.input}
          placeholder="Enter your age"
          keyboardType="number-pad"
          value={age}
          onChangeText={setAge}
        />

        {/* Sex - mandatory */}
        <Text style={styles.label}>Sex *</Text>
        <View style={styles.sexRow}>
          {SEX_OPTIONS.map(opt => (
            <TouchableOpacity
              key={opt.value}
              style={[styles.sexOption, sex === opt.value && styles.sexOptionSelected]}
              onPress={() => setSex(opt.value)}>
              <Text
                style={[
                  styles.sexOptionText,
                  sex === opt.value && styles.sexOptionTextSelected,
                ]}>
                {opt.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Location - mandatory */}
        <Text style={styles.label}>Location / Address *</Text>
        <TextInput
          style={styles.input}
          placeholder="e.g. Gulu, Uganda"
          value={location}
          onChangeText={setLocation}
          autoCapitalize="words"
        />

        {/* National ID - optional */}
        <Text style={styles.label}>National ID (Optional)</Text>
        <TextInput
          style={styles.input}
          placeholder="Enter national ID number"
          value={nationalId}
          onChangeText={setNationalId}
          autoCapitalize="characters"
        />

        {/* Blood Group */}
        <Text style={styles.label}>Blood Group (Optional)</Text>
        <View style={styles.bloodGroupRow}>
          {BLOOD_GROUPS.map(bg => (
            <TouchableOpacity
              key={bg}
              style={[styles.bgOption, bloodGroup === bg && styles.bgOptionSelected]}
              onPress={() => setBloodGroup(prev => (prev === bg ? '' : bg))}>
              <Text style={[styles.bgOptionText, bloodGroup === bg && styles.bgOptionTextSelected]}>{bg}</Text>
            </TouchableOpacity>
          ))}
        </View>

        {/* Medical Info */}
        <Text style={styles.sectionHeader}>Medical Information (Optional)</Text>

        <Text style={styles.label}>Known Allergies</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          placeholder="e.g. Penicillin, Sulfa drugs"
          value={allergies}
          onChangeText={setAllergies}
          multiline
          numberOfLines={2}
          textAlignVertical="top"
        />

        <Text style={styles.label}>Chronic Conditions</Text>
        <TextInput
          style={[styles.input, styles.textArea]}
          placeholder="e.g. Diabetes, Hypertension"
          value={chronicConditions}
          onChangeText={setChronicConditions}
          multiline
          numberOfLines={2}
          textAlignVertical="top"
        />

        {/* Emergency Contact */}
        <Text style={styles.sectionHeader}>Emergency Contact (Optional)</Text>

        <Text style={styles.label}>Contact Name</Text>
        <TextInput
          style={styles.input}
          placeholder="Enter emergency contact name"
          value={emergencyContactName}
          onChangeText={setEmergencyContactName}
          autoCapitalize="words"
        />

        <Text style={styles.label}>Contact Phone</Text>
        <TextInput
          style={styles.input}
          placeholder="+256..."
          value={emergencyContactPhone}
          onChangeText={setEmergencyContactPhone}
          keyboardType="phone-pad"
        />

        {/* Password */}
        <Text style={styles.label}>Password *</Text>
        <TextInput
          style={styles.input}
          placeholder="Min 8 chars, upper+lower+number"
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          autoCapitalize="none"
        />

        {/* Confirm Password */}
        <Text style={styles.label}>Confirm Password *</Text>
        <TextInput
          style={styles.input}
          placeholder="Re-enter password"
          secureTextEntry
          value={confirmPassword}
          onChangeText={setConfirmPassword}
          autoCapitalize="none"
        />

        <TouchableOpacity
          style={styles.button}
          onPress={handleRegister}
          disabled={loading}>
          <Text style={styles.buttonText}>
            {loading ? 'Creating Account...' : 'Sign Up'}
          </Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => navigation.navigate('Login')}>
          <Text style={styles.loginText}>
            Already have an account?{' '}
            <Text style={styles.loginLink}>Sign In</Text>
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
    backgroundColor: '#fff',
  },
  contentContainer: {
    padding: SIZES.padding * 2,
    paddingBottom: SIZES.padding * 4,
  },
  title: {
    fontSize: 28,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    marginTop: SIZES.padding * 2,
    marginBottom: SIZES.padding / 2,
  },
  subtitle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#666',
    marginBottom: SIZES.padding * 2,
  },
  form: {
    marginTop: SIZES.padding,
  },
  label: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    marginBottom: SIZES.padding / 3,
    marginTop: SIZES.padding / 2,
  },
  input: {
    height: 50,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    marginBottom: SIZES.padding / 2,
    fontSize: 16,
    fontFamily: FONTS.regular,
    backgroundColor: '#fafafa',
  },
  sexRow: {
    flexDirection: 'row',
    gap: SIZES.padding / 2,
    marginBottom: SIZES.padding / 2,
  },
  sexOption: {
    flex: 1,
    height: 44,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fafafa',
  },
  sexOptionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  sexOptionText: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  sexOptionTextSelected: {
    color: '#fff',
  },
  button: {
    height: 52,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: SIZES.padding * 1.5,
    marginBottom: SIZES.padding,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  loginText: {
    textAlign: 'center',
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: '#666',
    marginTop: SIZES.padding,
  },
  loginLink: {
    color: COLORS.primary,
    fontFamily: FONTS.bold,
  },
  sectionHeader: {
    fontSize: 15,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginTop: SIZES.padding,
    marginBottom: SIZES.padding / 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: 4,
  },
  bloodGroupRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZES.padding / 3,
    marginBottom: SIZES.padding / 2,
  },
  bgOption: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: SIZES.borderRadius,
    backgroundColor: '#fafafa',
  },
  bgOptionSelected: {
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primary,
  },
  bgOptionText: {
    fontSize: 13,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  bgOptionTextSelected: {
    color: '#fff',
  },
  textArea: {
    height: 70,
    paddingTop: 10,
  },
});

export default RegisterScreen;
