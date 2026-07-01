import React, { useEffect } from 'react';
import { View, FlatList, StyleSheet } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { useListRequestsQuery } from '../../redux/api/endpoints';
import { mobileWsService } from '../../services/websocketService';
import RequestCard from '../../components/RequestCard';
import EmptyState from '../../components/EmptyState';
import LoadingSpinner from '../../components/LoadingSpinner';
import { COLORS, SIZES } from '../../utils/constants';

const RequestQueueScreen: React.FC = () => {
  const navigation = useNavigation();
  const { data, isLoading, refetch } = useListRequestsQuery({ status: 'pending' }, { pollingInterval: 30000 });

  // Refresh list instantly when a new request arrives via WebSocket
  useEffect(() => {
    const handler = () => refetch();
    mobileWsService.on('request_created', handler);
    mobileWsService.on('request_updated', handler);
    return () => {
      mobileWsService.off('request_created', handler);
      mobileWsService.off('request_updated', handler);
    };
  }, [refetch]);

  if (isLoading) {
    return <LoadingSpinner fullScreen />;
  }

  const requests = data?.data || [];

  return (
    <View style={styles.container}>
      <FlatList
        data={requests}
        keyExtractor={(item) => (item.id ?? item.request_id ?? Math.random()).toString()}
        renderItem={({ item }) => (
          <RequestCard
            request={item}
            onPress={() =>
              (navigation as any).navigate('RequestAlert', { requestId: item.id ?? item.request_id })
            }
          />
        )}
        contentContainerStyle={styles.list}
        onRefresh={refetch}
        refreshing={isLoading}
        ListEmptyComponent={
          <EmptyState
            icon="clipboard-check"
            title="No Pending Requests"
            message="All requests have been handled"
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  list: {
    padding: SIZES.padding,
  },
});

export default RequestQueueScreen;
