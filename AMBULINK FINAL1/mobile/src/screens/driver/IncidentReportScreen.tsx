import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ScrollView,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSelector } from 'react-redux';
import { RootState } from '../../redux/store';
import { useCreateIncidentReportMutation } from '../../redux/api/endpoints';
import gpsService from '../../services/gpsService';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

const INCIDENT_TYPES = [
  { value: 'accident',          label: 'Accident',          icon: 'car-crash',        color: '#DC2626' },
  { value: 'breakdown',         label: 'Breakdown',         icon: 'car-wrench',       color: '#EF4444' },
  { value: 'medical',           label: 'Medical Emergency', icon: 'hospital-box',     color: '#F97316' },
  { value: 'road_hazard',       label: 'Road Hazard',       icon: 'road-variant',     color: '#8B5CF6' },
  { value: 'patient_behavior',  label: 'Patient Behavior',  icon: 'account-alert',    color: '#3B82F6' },
  { value: 'other',             label: 'Other',             icon: 'alert-circle',     color: '#6B7280' },
];

const SEVERITY_LEVELS = [
  { value: 'low',      label: 'Low',      desc: 'Trip can continue',        color: '#10B981' },
  { value: 'medium',   label: 'Medium',   desc: 'Trip may be delayed',      color: '#F59E0B' },
  { value: 'high',     label: 'High',     desc: 'Trip cannot continue',     color: '#EF4444' },
  { value: 'critical', label: 'Critical', desc: 'Immediate danger',         color: '#DC2626' },
];

const IncidentReportScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const deployment = useSelector((state: RootState) => state.driver.deployment);
  const [createIncident, { isLoading }] = useCreateIncidentReportMutation();

  const [incidentType, setIncidentType] = useState('');
  const [severity, setSeverity] = useState('medium');
  const [description, setDescription] = useState('');
  const [capturedLocation, setCapturedLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [capturingGps, setCapturingGps] = useState(false);

  const captureLocation = async () => {
    setCapturingGps(true);
    try {
      const loc = await gpsService.getCurrentPosition();
      if (loc) {
        setCapturedLocation({ lat: loc.lat, lng: loc.lng });
        Alert.alert('Location Captured', `${loc.lat.toFixed(5)}, ${loc.lng.toFixed(5)}`);
      } else {
        Alert.alert('GPS Unavailable', 'Could not get GPS location. You can still submit without it.');
      }
    } catch {
      Alert.alert('GPS Error', 'Failed to get location');
    } finally {
      setCapturingGps(false);
    }
  };

  const handleSubmit = async () => {
    if (!incidentType) {
      Alert.alert('Incident Type Required', 'Please select the type of incident.');
      return;
    }
    if (!description.trim() || description.trim().length < 20) {
      Alert.alert('Description Required', 'Please describe the incident (minimum 20 characters).');
      return;
    }
    if (!deployment?.ambulanceId) {
      Alert.alert('No Active Deployment', 'You must be deployed to submit an incident report.');
      return;
    }

    try {
      await createIncident({
        incident_type: incidentType,
        severity,
        description: description.trim(),
        ambulance_id: deployment.ambulanceId,
        latitude: capturedLocation?.lat,
        longitude: capturedLocation?.lng,
      }).unwrap();

      Alert.alert(
        'Incident Reported',
        'Your incident report has been submitted. Fleet management has been notified.',
        [{ text: 'OK', onPress: () => navigation.goBack() }]
      );
    } catch (error: any) {
      Alert.alert('Error', error.data?.error?.message || 'Failed to submit incident report');
    }
  };

  const selectedType = INCIDENT_TYPES.find(t => t.value === incidentType);
  const selectedSeverity = SEVERITY_LEVELS.find(s => s.value === severity)!;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <View style={styles.headerSection}>
        <Icon name="alert-circle" size={48} color={COLORS.primary} />
        <Text style={styles.title}>Report Incident</Text>
        <Text style={styles.subtitle}>
          Report accidents, breakdowns, medical emergencies, road hazards, patient behavior issues, or other incidents.
        </Text>
      </View>

      {/* Incident Type */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Incident Type *</Text>
        <View style={styles.typeGrid}>
          {INCIDENT_TYPES.map(type => (
            <TouchableOpacity
              key={type.value}
              style={[
                styles.typeCard,
                incidentType === type.value && { borderColor: type.color, backgroundColor: type.color + '12' },
              ]}
              onPress={() => setIncidentType(type.value)}
            >
              <Icon name={type.icon} size={28} color={incidentType === type.value ? type.color : COLORS.textSecondary} />
              <Text style={[styles.typeLabel, incidentType === type.value && { color: type.color, fontWeight: '700' }]}>
                {type.label}
              </Text>
              {incidentType === type.value && (
                <Icon name="check-circle" size={16} color={type.color} style={styles.checkIcon} />
              )}
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {/* Severity */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Severity *</Text>
        <View style={styles.severityRow}>
          {SEVERITY_LEVELS.map(sev => (
            <TouchableOpacity
              key={sev.value}
              style={[
                styles.severityBtn,
                severity === sev.value && { borderColor: sev.color, backgroundColor: sev.color + '18' },
              ]}
              onPress={() => setSeverity(sev.value)}
            >
              <Text style={[styles.severityLabel, severity === sev.value && { color: sev.color, fontWeight: '700' }]}>
                {sev.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <Text style={[styles.severityDesc, { color: selectedSeverity.color }]}>
          {selectedSeverity.desc}
        </Text>
      </View>

      {/* Description */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Description *</Text>
        <TextInput
          style={styles.descInput}
          multiline
          numberOfLines={5}
          placeholder={
            selectedType
              ? `Describe the ${selectedType.label.toLowerCase()}... (include location, severity, any third-party involvement)`
              : 'Describe what happened... (minimum 20 characters)'
          }
          placeholderTextColor={COLORS.textSecondary}
          value={description}
          onChangeText={setDescription}
          textAlignVertical="top"
        />
        <Text style={[styles.charCount, description.length < 20 && description.length > 0 && styles.charCountError]}>
          {description.length} characters {description.length < 20 && description.length > 0 ? '(min 20)' : ''}
        </Text>
      </View>

      {/* GPS Location */}
      <View style={styles.card}>
        <Text style={styles.sectionLabel}>Incident Location</Text>
        <TouchableOpacity
          style={[styles.gpsBtn, capturedLocation && styles.gpsBtnSuccess]}
          onPress={captureLocation}
          disabled={capturingGps}
        >
          <Icon
            name={capturedLocation ? 'map-marker-check' : 'crosshairs-gps'}
            size={20}
            color={capturedLocation ? '#10B981' : COLORS.primary}
          />
          <Text style={[styles.gpsBtnText, capturedLocation && styles.gpsBtnTextSuccess]}>
            {capturingGps ? 'Getting GPS...' : capturedLocation
              ? `${capturedLocation.lat.toFixed(5)}, ${capturedLocation.lng.toFixed(5)}`
              : 'Capture Current Location'}
          </Text>
        </TouchableOpacity>
        <Text style={styles.gpsHint}>Optional — tap to capture your GPS position at the incident scene</Text>
      </View>

      {/* Submit */}
      <TouchableOpacity
        style={[styles.submitBtn, (isLoading || !incidentType || description.trim().length < 20) && styles.submitBtnDisabled]}
        onPress={handleSubmit}
        disabled={isLoading || !incidentType || description.trim().length < 20}
      >
        <Icon name="send" size={20} color={COLORS.white} style={{ marginRight: 8 }} />
        <Text style={styles.submitBtnText}>{isLoading ? 'Submitting Report...' : 'Submit Incident Report'}</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.cancelBtn} onPress={() => navigation.goBack()}>
        <Text style={styles.cancelText}>Cancel</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SIZES.padding, paddingBottom: 40 },
  headerSection: { alignItems: 'center', marginBottom: 20 },
  title: { fontSize: FONTS.h2, fontWeight: '700', color: COLORS.text, marginTop: 10 },
  subtitle: { fontSize: FONTS.small, color: COLORS.textSecondary, textAlign: 'center', marginTop: 6, lineHeight: 20 },
  card: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 2,
  },
  sectionLabel: { fontSize: FONTS.body, fontWeight: '700', color: COLORS.text, marginBottom: 12 },
  typeGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  typeCard: {
    width: '46%',
    borderWidth: 2,
    borderColor: COLORS.border,
    borderRadius: 10,
    padding: 12,
    alignItems: 'center',
    backgroundColor: COLORS.white,
    position: 'relative',
  },
  typeLabel: { fontSize: 12, color: COLORS.text, textAlign: 'center', marginTop: 6 },
  checkIcon: { position: 'absolute', top: 6, right: 6 },
  severityRow: { flexDirection: 'row', gap: 8 },
  severityBtn: {
    flex: 1,
    borderWidth: 2,
    borderColor: COLORS.border,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: 'center',
  },
  severityLabel: { fontSize: 13, color: COLORS.text },
  severityDesc: { fontSize: 12, marginTop: 8, textAlign: 'center' },
  descInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 12,
    fontSize: FONTS.body,
    color: COLORS.text,
    minHeight: 110,
  },
  charCount: { fontSize: 11, color: COLORS.textSecondary, marginTop: 4, textAlign: 'right' },
  charCountError: { color: '#EF4444' },
  gpsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: 8,
    padding: 12,
    backgroundColor: COLORS.primary + '08',
  },
  gpsBtnSuccess: { borderColor: '#10B981', backgroundColor: '#10B98108' },
  gpsBtnText: { fontSize: FONTS.small, color: COLORS.primary, marginLeft: 8, flex: 1 },
  gpsBtnTextSuccess: { color: '#10B981' },
  gpsHint: { fontSize: 11, color: COLORS.textSecondary, marginTop: 8 },
  submitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitBtnText: { color: COLORS.white, fontSize: FONTS.body, fontWeight: '700' },
  cancelBtn: { alignItems: 'center', paddingVertical: 10 },
  cancelText: { color: COLORS.textSecondary, fontSize: FONTS.small },
});

export default IncidentReportScreen;
