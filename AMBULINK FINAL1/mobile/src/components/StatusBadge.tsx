import React from 'react';
import {View, Text, StyleSheet} from 'react-native';
import {COLORS, FONTS, SIZES} from '../utils/constants';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md' | 'lg';
}

const StatusBadge: React.FC<StatusBadgeProps> = ({status, size = 'md'}) => {
  const getStatusColor = (status: string) => {
    switch (status) {
      case 'pending':
      case 'pending_no_units':
        return COLORS.warning;
      case 'accepted':
      case 'in_progress':
        return COLORS.primary;
      case 'transporting':
        return COLORS.secondary;
      case 'completed':
        return COLORS.success;
      case 'cancelled':
      case 'cancelled_admin':
      case 'failed':
        return COLORS.danger;
      default:
        return COLORS.offline;
    }
  };

  const getStatusText = (status: string) => {
    return status.replace(/_/g, ' ').toUpperCase();
  };

  const color = getStatusColor(status);
  const sizeStyles = {
    sm: {fontSize: 10, paddingHorizontal: 6, paddingVertical: 2},
    md: {fontSize: 12, paddingHorizontal: 8, paddingVertical: 4},
    lg: {fontSize: 14, paddingHorizontal: 10, paddingVertical: 6},
  };

  return (
    <View
      style={[
        styles.badge,
        {backgroundColor: `${color}20`},
        sizeStyles[size],
      ]}>
      <Text style={[styles.text, {color}, {fontSize: sizeStyles[size].fontSize}]}>
        {getStatusText(status)}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    borderRadius: SIZES.borderRadius / 2,
    alignSelf: 'flex-start',
  },
  text: {
    fontFamily: FONTS.bold,
  },
});

export default StatusBadge;
