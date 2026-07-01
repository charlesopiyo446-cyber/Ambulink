import React, { useState } from 'react';
import {
  View, Text, TextInput, TouchableOpacity, StyleSheet, Alert, ScrollView,
} from 'react-native';
import { useNavigation, useRoute, RouteProp } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSubmitFeedbackMutation } from '../../redux/api/endpoints';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

type RouteParams = { Feedback: { requestId: number } };

const StarRating: React.FC<{
  label: string;
  value: number;
  onChange: (v: number) => void;
}> = ({ label, value, onChange }) => (
  <View style={styles.ratingRow}>
    <Text style={styles.ratingLabel}>{label}</Text>
    <View style={styles.stars}>
      {[1, 2, 3, 4, 5].map(star => (
        <TouchableOpacity key={star} onPress={() => onChange(star)} style={styles.starBtn}>
          <Icon
            name={star <= value ? 'star' : 'star-outline'}
            size={28}
            color={star <= value ? '#F59E0B' : COLORS.textSecondary}
          />
        </TouchableOpacity>
      ))}
    </View>
  </View>
);

const FeedbackScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<RouteProp<RouteParams, 'Feedback'>>();
  const { requestId } = route.params;

  const [submitFeedback, { isLoading }] = useSubmitFeedbackMutation();
  const [rating, setRating] = useState(0);
  const [responseTimeRating, setResponseTimeRating] = useState(0);
  const [driverConductRating, setDriverConductRating] = useState(0);
  const [vehicleConditionRating, setVehicleConditionRating] = useState(0);
  const [comment, setComment] = useState('');

  const handleSubmit = async () => {
    if (rating === 0) {
      Alert.alert('Rating Required', 'Please select at least an overall rating (1–5 stars).');
      return;
    }
    try {
      await submitFeedback({
        requestId,
        rating,
        comment: comment.trim() || undefined,
        response_time_rating: responseTimeRating || undefined,
        driver_conduct_rating: driverConductRating || undefined,
        vehicle_condition_rating: vehicleConditionRating || undefined,
      }).unwrap();

      Alert.alert('Thank You!', 'Your feedback has been submitted.', [
        { text: 'Done', onPress: () => navigation.navigate('RequestHistory') },
      ]);
    } catch (error: any) {
      Alert.alert('Error', error.data?.error?.message || 'Failed to submit feedback');
    }
  };

  const handleSkip = () => navigation.navigate('RequestHistory');

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.header}>
        <Icon name="star-circle" size={52} color={COLORS.primary} />
        <Text style={styles.title}>Rate Your Experience</Text>
        <Text style={styles.subtitle}>Your feedback helps improve our service — Trip #{requestId}</Text>
      </View>

      <View style={styles.card}>
        <StarRating label="Overall Rating *" value={rating} onChange={setRating} />
        <View style={styles.divider} />
        <StarRating label="Response Time" value={responseTimeRating} onChange={setResponseTimeRating} />
        <View style={styles.divider} />
        <StarRating label="Driver Conduct" value={driverConductRating} onChange={setDriverConductRating} />
        <View style={styles.divider} />
        <StarRating label="Vehicle Condition" value={vehicleConditionRating} onChange={setVehicleConditionRating} />
      </View>

      <View style={styles.card}>
        <Text style={styles.commentLabel}>Additional Comments (optional)</Text>
        <TextInput
          style={styles.commentInput}
          multiline
          numberOfLines={4}
          placeholder="Tell us about your experience..."
          placeholderTextColor={COLORS.textSecondary}
          value={comment}
          onChangeText={setComment}
          textAlignVertical="top"
        />
      </View>

      <TouchableOpacity
        style={[styles.submitBtn, (isLoading || rating === 0) && styles.submitBtnDisabled]}
        onPress={handleSubmit}
        disabled={isLoading || rating === 0}
      >
        <Text style={styles.submitBtnText}>{isLoading ? 'Submitting...' : 'Submit Feedback'}</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.skipBtn} onPress={handleSkip}>
        <Text style={styles.skipText}>Skip for now</Text>
      </TouchableOpacity>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SIZES.padding, paddingBottom: 40 },
  header: { alignItems: 'center', marginBottom: 24 },
  title: { fontSize: FONTS.h2, fontWeight: '700', color: COLORS.text, marginTop: 12 },
  subtitle: { fontSize: FONTS.body, color: COLORS.textSecondary, textAlign: 'center', marginTop: 6 },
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
  ratingRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  ratingLabel: { fontSize: FONTS.body, color: COLORS.text, flex: 1 },
  stars: { flexDirection: 'row' },
  starBtn: { padding: 2 },
  divider: { height: 1, backgroundColor: COLORS.border, marginVertical: 4 },
  commentLabel: { fontSize: FONTS.body, fontWeight: '600', color: COLORS.text, marginBottom: 10 },
  commentInput: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 8,
    padding: 12,
    fontSize: FONTS.body,
    color: COLORS.text,
    minHeight: 90,
  },
  submitBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    marginBottom: 12,
  },
  submitBtnDisabled: { opacity: 0.5 },
  submitBtnText: { color: COLORS.white, fontSize: FONTS.body, fontWeight: '700' },
  skipBtn: { alignItems: 'center', paddingVertical: 10 },
  skipText: { color: COLORS.textSecondary, fontSize: FONTS.small },
});

export default FeedbackScreen;
