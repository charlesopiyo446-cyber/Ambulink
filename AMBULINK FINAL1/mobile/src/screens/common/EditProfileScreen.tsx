import React, {useState, useEffect} from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ScrollView,
} from 'react-native';
import {useSelector} from 'react-redux';
import {useNavigation} from '@react-navigation/native';
import {RootState} from '../../redux/store';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import {validatePhone} from '../../utils/validators';
import LoadingSpinner from '../../components/LoadingSpinner';
import apiClient from '../../services/api';

const SEX_OPTIONS = [
  {label: 'Male', value: 'male'},
  {label: 'Female', value: 'female'},
  {label: 'Other', value: 'other'},
];

const BLOOD_GROUPS = ['A+','A-','B+','B-','AB+','AB-','O+','O-'];

const EditProfileScreen: React.FC = () => {
  const navigation = useNavigation();
  const user = useSelector((state: RootState) => state.auth.user);

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [age, setAge] = useState('');
  const [sex, setSex] = useState('');
  const [location, setLocation] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [allergies, setAllergies] = useState('');
  const [chronicConditions, setChronicConditions] = useState('');
  const [emergencyContactName, setEmergencyContactName] = useState('');
  const [emergencyContactPhone, setEmergencyContactPhone] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    apiClient.get('/users/me').then(res => {
      const u = res.data?.data?.user;
      if (u) {
        setFullName(u.fullName || u.full_name || '');
        setAge(u.age ? String(u.age) : '');
        setSex(u.sex || '');
        setLocation(u.location || '');
        setBloodGroup(u.bloodGroup || '');
        setAllergies(u.allergies || '');
        setChronicConditions(u.chronicConditions || '');
        setEmergencyContactName(u.emergencyContactName || u.emergency_contact_name || '');
        setEmergencyContactPhone(u.emergencyContactPhone || u.emergency_contact_phone || '');
      }
    }).catch(() => {});
  }, []);

  const handleSave = async () => {
    if (!fullName.trim()) {
      Alert.alert('Invalid Name', 'Please enter your full name');
      return;
    }

    if (age && (isNaN(Number(age)) || Number(age) < 1 || Number(age) > 120)) {
      Alert.alert('Invalid Age', 'Please enter a valid age (1-120)');
      return;
    }

    if (emergencyContactPhone && !validatePhone(emergencyContactPhone)) {
      Alert.alert('Invalid Phone', 'Please enter a valid emergency contact phone number');
      return;
    }

    setLoading(true);
    try {
      const payload: any = {
        fullName: fullName.trim(),
        emergencyContactName: emergencyContactName.trim() || undefined,
        emergencyContactPhone: emergencyContactPhone.trim() || undefined,
      };

      if (age) payload.age = parseInt(age);
      if (sex) payload.sex = sex;
      if (location.trim()) payload.location = location.trim();
      if (bloodGroup) payload.bloodGroup = bloodGroup;
      if (allergies.trim()) payload.allergies = allergies.trim();
      if (chronicConditions.trim()) payload.chronicConditions = chronicConditions.trim();

      await apiClient.patch('/users/me', payload);

      Alert.alert('Success', 'Profile updated successfully');
      navigation.goBack();
    } catch (error: any) {
      const msg =
        error.response?.data?.error?.message ||
        error.response?.data?.message ||
        'Failed to update profile';
      Alert.alert('Error', msg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Edit Profile</Text>

      <Text style={styles.label}>Full Name</Text>
      <TextInput
        style={styles.input}
        value={fullName}
        onChangeText={setFullName}
        placeholder="Enter your full name"
        autoCapitalize="words"
      />

      <Text style={styles.label}>Age</Text>
      <TextInput
        style={styles.input}
        value={age}
        onChangeText={setAge}
        placeholder="Enter your age"
        keyboardType="number-pad"
      />

      <Text style={styles.label}>Sex</Text>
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

      <Text style={styles.label}>Location / Address</Text>
      <TextInput
        style={styles.input}
        value={location}
        onChangeText={setLocation}
        placeholder="e.g. Gulu, Uganda"
        autoCapitalize="words"
      />

      <Text style={styles.sectionHeader}>Medical Information</Text>

      <Text style={styles.label}>Blood Group</Text>
      <View style={styles.bloodGroupRow}>
        {BLOOD_GROUPS.map(bg => (
          <TouchableOpacity
            key={bg}
            style={[styles.bgOption, bloodGroup === bg && styles.bgOptionSelected]}
            onPress={() => setBloodGroup(bg)}>
            <Text style={[styles.bgOptionText, bloodGroup === bg && styles.bgOptionTextSelected]}>{bg}</Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.label}>Known Allergies</Text>
      <TextInput
        style={[styles.input, styles.textArea]}
        value={allergies}
        onChangeText={setAllergies}
        placeholder="e.g. Penicillin, Sulfa drugs (optional)"
        multiline
        numberOfLines={2}
      />

      <Text style={styles.label}>Chronic Conditions</Text>
      <TextInput
        style={[styles.input, styles.textArea]}
        value={chronicConditions}
        onChangeText={setChronicConditions}
        placeholder="e.g. Diabetes, Hypertension (optional)"
        multiline
        numberOfLines={2}
      />

      <Text style={styles.sectionHeader}>Emergency Contact</Text>

      <Text style={styles.label}>Emergency Contact Name</Text>
      <TextInput
        style={styles.input}
        value={emergencyContactName}
        onChangeText={setEmergencyContactName}
        placeholder="Enter emergency contact name"
        autoCapitalize="words"
      />

      <Text style={styles.label}>Emergency Contact Phone</Text>
      <TextInput
        style={styles.input}
        value={emergencyContactPhone}
        onChangeText={setEmergencyContactPhone}
        placeholder="+256..."
        keyboardType="phone-pad"
      />

      <TouchableOpacity style={styles.button} onPress={handleSave} disabled={loading}>
        <Text style={styles.buttonText}>{loading ? 'Saving...' : 'Save Changes'}</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.cancelButton} onPress={() => navigation.goBack()}>
        <Text style={styles.cancelButtonText}>Cancel</Text>
      </TouchableOpacity>

      {loading && <LoadingSpinner fullScreen />}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  content: {
    padding: SIZES.padding * 2,
    paddingBottom: SIZES.padding * 4,
  },
  title: {
    fontSize: 24,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: SIZES.padding * 2,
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
    borderColor: COLORS.border,
    borderRadius: SIZES.borderRadius,
    paddingHorizontal: SIZES.padding,
    marginBottom: SIZES.padding / 2,
    fontSize: 15,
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
    borderColor: COLORS.border,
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
  sectionHeader: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginTop: SIZES.padding * 1.5,
    marginBottom: SIZES.padding / 2,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingBottom: SIZES.padding / 3,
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
    borderColor: COLORS.border,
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
    textAlignVertical: 'top',
  },
  button: {
    height: 50,
    backgroundColor: COLORS.primary,
    borderRadius: SIZES.borderRadius,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: SIZES.padding * 1.5,
  },
  buttonText: {
    color: '#fff',
    fontSize: 16,
    fontFamily: FONTS.bold,
  },
  cancelButton: {
    height: 50,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: SIZES.padding,
  },
  cancelButtonText: {
    color: COLORS.textSecondary,
    fontSize: 16,
    fontFamily: FONTS.medium,
  },
});

export default EditProfileScreen;
