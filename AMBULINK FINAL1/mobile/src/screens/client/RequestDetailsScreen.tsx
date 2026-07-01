import React from 'react';
import {View, Text, ScrollView, StyleSheet} from 'react-native';
import {RouteProp, useRoute} from '@react-navigation/native';
import {useGetRequestQuery} from '../../redux/api/endpoints';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import {formatDateTime, formatDistance, formatDuration} from '../../utils/formatters';
import {num, isValidCoord} from '../../utils/coords';
import LoadingSpinner from '../../components/LoadingSpinner';
import StatusBadge from '../../components/StatusBadge';

type RouteParams = {
  RequestDetails: {requestId: number};
};

const RequestDetailsScreen: React.FC = () => {
  const route = useRoute<RouteProp<RouteParams, 'RequestDetails'>>();
  const {requestId} = route.params;
  const {data, isLoading} = useGetRequestQuery(requestId);

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  const request = data?.data;

  return (
    <ScrollView style={styles.container}>
      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Status</Text>
        <StatusBadge status={request?.status} />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Request Information</Text>
        <View style={styles.row}>
          <Text style={styles.label}>Request ID:</Text>
          <Text style={styles.value}>#{request?.id}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Type:</Text>
          <Text style={styles.value}>{request?.request_type}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Emergency Type:</Text>
          <Text style={styles.value}>{request?.emergency_type || 'N/A'}</Text>
        </View>
        <View style={styles.row}>
          <Text style={styles.label}>Created:</Text>
          <Text style={styles.value}>{formatDateTime(request?.created_at)}</Text>
        </View>
      </View>

      {request?.response_time_s && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Response Time</Text>
          <Text style={styles.value}>
            {formatDuration(request.response_time_s)}
          </Text>
        </View>
      )}

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>Location</Text>
        <Text style={styles.value}>{request?.scene_address || 'N/A'}</Text>
        <Text style={styles.coordinates}>
          {isValidCoord(request?.scene_lat, request?.scene_lng)
            ? `${num(request?.scene_lat).toFixed(6)}, ${num(request?.scene_lng).toFixed(6)}`
            : 'N/A'}
        </Text>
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
    padding: SIZES.padding * 1.5,
    marginBottom: SIZES.padding,
  },
  sectionTitle: {
    fontSize: 16,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: SIZES.padding,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SIZES.padding / 2,
  },
  label: {
    fontSize: 14,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
  },
  value: {
    fontSize: 14,
    fontFamily: FONTS.medium,
    color: COLORS.text,
  },
  coordinates: {
    fontSize: 12,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginTop: SIZES.padding / 4,
  },
});

export default RequestDetailsScreen;
