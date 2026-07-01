import React from 'react';
import {View, Text, TouchableOpacity, StyleSheet} from 'react-native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS, FONTS, SIZES} from '../utils/constants';
import {formatDateTime} from '../utils/formatters';
import StatusBadge from './StatusBadge';

interface RequestCardProps {
  request: any;
  onPress: () => void;
}

const RequestCard: React.FC<RequestCardProps> = ({request, onPress}) => {
  return (
    <TouchableOpacity style={styles.card} onPress={onPress}>
      <View style={styles.header}>
        <View style={styles.headerLeft}>
          <Icon name="ambulance" size={24} color={COLORS.primary} />
          <Text style={styles.requestId}>#{request.id}</Text>
        </View>
        <StatusBadge status={request.status} />
      </View>

      <View style={styles.content}>
        <View style={styles.row}>
          <Icon name="map-marker" size={16} color={COLORS.textSecondary} />
          <Text style={styles.address} numberOfLines={1}>
            {request.scene_address || 'Location unavailable'}
          </Text>
        </View>

        <View style={styles.row}>
          <Icon name="clock-outline" size={16} color={COLORS.textSecondary} />
          <Text style={styles.time}>{formatDateTime(request.created_at)}</Text>
        </View>

        {request.emergency_type && (
          <View style={styles.row}>
            <Icon name="alert-circle" size={16} color={COLORS.textSecondary} />
            <Text style={styles.type}>{request.emergency_type}</Text>
          </View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#fff',
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginBottom: SIZES.padding,
    elevation: 2,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  headerLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding / 2,
  },
  requestId: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
  },
  content: {
    gap: SIZES.padding / 2,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZES.padding / 2,
  },
  address: {
    flex: 1,
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.text,
  },
  time: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  type: {
    fontSize: 12,
    fontFamily: FONTS.medium,
    color: COLORS.text,
    textTransform: 'capitalize',
  },
});

export default RequestCard;
