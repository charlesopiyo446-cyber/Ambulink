import React, {useState} from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  Linking,
  Alert,
} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS, FONTS, SIZES} from '../../utils/constants';

interface FAQ {
  question: string;
  answer: string;
}

const FAQS: FAQ[] = [
  {
    question: 'How do I request an emergency ambulance?',
    answer:
      'On the Home screen, press and hold the red SOS button for 2 seconds. The app will detect your GPS location and dispatch the nearest available ambulance automatically.',
  },
  {
    question: 'How do I book a non-emergency ambulance?',
    answer:
      'Tap "Book Ambulance" on the Home screen. Fill in your destination, preferred pickup time, and payment method, then confirm your booking.',
  },
  {
    question: 'What if my GPS location is not detected?',
    answer:
      'Ensure Location / GPS is turned ON in your phone settings and that AMBULINK has location permission. Move to an open area for better signal. You can still dispatch an emergency and provide your address to the operator.',
  },
  {
    question: 'How do I track my ambulance after requesting?',
    answer:
      'After submitting a request you are taken to the Request Tracking screen where you can see the ambulance moving toward you in real time, along with estimated arrival time.',
  },
  {
    question: 'How do I cancel a request?',
    answer:
      'Go to Request History, open the active request, and tap Cancel. Note: cancellations may incur a fee once a driver has been assigned.',
  },
  {
    question: 'How do I update my profile or change my password?',
    answer:
      'Go to the Profile tab, then tap "Edit Profile" to update your name and emergency contact, or "Change Password" to set a new password.',
  },
  {
    question: 'Which payment methods are accepted?',
    answer:
      'Cash on arrival and Mobile Money (MTN MoMo / Airtel Money) are both supported. Select your preferred method during booking.',
  },
];

const HelpSupportScreen: React.FC = () => {
  const [expandedIndex, setExpandedIndex] = useState<number | null>(null);

  const toggle = (i: number) =>
    setExpandedIndex(prev => (prev === i ? null : i));

  const callSupport = () => {
    const phone = 'tel:+256800100911';
    Linking.canOpenURL(phone).then(supported => {
      if (supported) {
        Linking.openURL(phone);
      } else {
        Alert.alert('Call Support', 'Dial +256 800 100 911 to reach AMBULINK support.');
      }
    });
  };

  const emailSupport = () => {
    Linking.openURL('mailto:support@ambulink.ug').catch(() =>
      Alert.alert('Email Support', 'Send an email to support@ambulink.ug'),
    );
  };

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Banner */}
      <View style={styles.banner}>
        <Icon name="lifebuoy" size={40} color="#fff" />
        <Text style={styles.bannerTitle}>Help & Support</Text>
        <Text style={styles.bannerSub}>We're here 24 / 7 for emergencies</Text>
      </View>

      {/* Emergency notice */}
      <View style={styles.emergencyCard}>
        <Icon name="alert-circle" size={24} color={COLORS.emergency} />
        <Text style={styles.emergencyText}>
          For life-threatening emergencies dial{' '}
          <Text style={styles.emergencyNumber}>911</Text> or use the SOS button in the app immediately.
        </Text>
      </View>

      {/* Contact cards */}
      <Text style={styles.sectionTitle}>Contact Us</Text>

      <TouchableOpacity style={styles.contactCard} onPress={callSupport} activeOpacity={0.8}>
        <View style={[styles.contactIcon, {backgroundColor: `${COLORS.success}18`}]}>
          <Icon name="phone" size={24} color={COLORS.success} />
        </View>
        <View style={styles.contactInfo}>
          <Text style={styles.contactLabel}>Support Hotline</Text>
          <Text style={styles.contactValue}>+256 800 100 911</Text>
          <Text style={styles.contactMeta}>Available 24 / 7</Text>
        </View>
        <Icon name="chevron-right" size={20} color={COLORS.textSecondary} />
      </TouchableOpacity>

      <TouchableOpacity style={styles.contactCard} onPress={emailSupport} activeOpacity={0.8}>
        <View style={[styles.contactIcon, {backgroundColor: `${COLORS.secondary}18`}]}>
          <Icon name="email" size={24} color={COLORS.secondary} />
        </View>
        <View style={styles.contactInfo}>
          <Text style={styles.contactLabel}>Email Support</Text>
          <Text style={styles.contactValue}>support@ambulink.ug</Text>
          <Text style={styles.contactMeta}>Response within 24 hours</Text>
        </View>
        <Icon name="chevron-right" size={20} color={COLORS.textSecondary} />
      </TouchableOpacity>

      {/* FAQs */}
      <Text style={styles.sectionTitle}>Frequently Asked Questions</Text>

      {FAQS.map((faq, i) => (
        <TouchableOpacity
          key={i}
          style={styles.faqCard}
          onPress={() => toggle(i)}
          activeOpacity={0.85}>
          <View style={styles.faqHeader}>
            <Text style={styles.faqQuestion}>{faq.question}</Text>
            <Icon
              name={expandedIndex === i ? 'chevron-up' : 'chevron-down'}
              size={20}
              color={COLORS.textSecondary}
            />
          </View>
          {expandedIndex === i && (
            <Text style={styles.faqAnswer}>{faq.answer}</Text>
          )}
        </TouchableOpacity>
      ))}

      {/* App version */}
      <View style={styles.versionRow}>
        <Text style={styles.versionText}>AMBULINK v2.1.0 — Made in Uganda 🇺🇬</Text>
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  banner: {
    backgroundColor: COLORS.primary,
    alignItems: 'center',
    paddingVertical: SIZES.padding * 3,
    paddingHorizontal: SIZES.padding * 2,
  },
  bannerTitle: {
    fontSize: 24,
    fontFamily: FONTS.bold,
    color: '#fff',
    marginTop: SIZES.padding,
  },
  bannerSub: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: '#ffffffcc',
    marginTop: 4,
  },
  emergencyCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: `${COLORS.emergency}12`,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.emergency,
    margin: SIZES.padding * 1.5,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    gap: 10,
  },
  emergencyText: {
    flex: 1,
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.text,
    lineHeight: 20,
  },
  emergencyNumber: {
    fontFamily: FONTS.bold,
    color: COLORS.emergency,
  },
  sectionTitle: {
    fontSize: 13,
    fontFamily: FONTS.bold,
    color: COLORS.textSecondary,
    letterSpacing: 0.8,
    marginHorizontal: SIZES.padding * 1.5,
    marginTop: SIZES.padding,
    marginBottom: SIZES.padding * 0.5,
    textTransform: 'uppercase',
  },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    marginHorizontal: SIZES.padding * 1.5,
    marginBottom: SIZES.padding,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  contactIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SIZES.padding,
  },
  contactInfo: {
    flex: 1,
  },
  contactLabel: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.textSecondary,
  },
  contactValue: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginTop: 2,
  },
  contactMeta: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  faqCard: {
    backgroundColor: '#fff',
    marginHorizontal: SIZES.padding * 1.5,
    marginBottom: SIZES.padding * 0.75,
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 2,
  },
  faqHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 8,
  },
  faqQuestion: {
    flex: 1,
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    lineHeight: 20,
  },
  faqAnswer: {
    fontSize: 13,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: SIZES.padding,
    lineHeight: 20,
  },
  versionRow: {
    alignItems: 'center',
    paddingVertical: SIZES.padding * 2,
  },
  versionText: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
});

export default HelpSupportScreen;
