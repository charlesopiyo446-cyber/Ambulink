import React from 'react';
import {View, Text, StyleSheet, Image} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS, FONTS, SIZES} from '../utils/constants';
import {formatPhoneNumber} from '../utils/formatters';

interface DriverInfoCardProps {
  driver: {
    fullName: string;
    phone: string;
    ambulance?: {
      plateNumber: string;
      model?: string;
    };
  };
}

const DriverInfoCard: React.FC<DriverInfoCardProps> = ({driver}) => {
  return (
    <View style={styles.card}>
      <View style={styles.avatar}>
        <Icon name="account" size={40} color={COLORS.primary} />
      </View>

      <View style={styles.info}>
        <Text style={styles.name}>{driver.fullName}</Text>
        <View style={styles.row}>
          <Icon name="phone" size={16} color={COLORS.textSecondary} />
          <Text style={styles.phone}>{formatPhoneNumber(driver.phone)}</Text>
        </View>
        {driver.ambulance && (
          <View style={styles.row}>
            <Icon name="ambulance" size={16} color={COLORS.textSecondary} />
            <Text style={styles.vehicle}>
              {driver.ambulance.plateNumber}
              {driver.ambulance.model && ` - ${driver.ambulance.model}`}
            </Text>
          </View>
        )}
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    padding: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    elevation: 2,
    alignItems: 'center',
  },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: `${COLORS.primary}20`,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: SIZES.padding,
  },
  info: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: SIZES.padding / 4,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding / 2,
    marginTop: SIZES.padding / 4,
  },
  phone: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  vehicle: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
});

export default DriverInfoCard;
