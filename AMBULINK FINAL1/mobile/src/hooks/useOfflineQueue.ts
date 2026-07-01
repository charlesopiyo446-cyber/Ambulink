import {useState, useEffect, useRef, useCallback} from 'react';
import {NativeModules} from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import apiClient from '../services/api';

const {SQLiteModule} = NativeModules;

interface UseOfflineQueueReturn {
  queueCount: number;
  isOnline: boolean;
  syncQueue: () => Promise<void>;
}

const useOfflineQueue = (): UseOfflineQueueReturn => {
  const [queueCount, setQueueCount] = useState(0);
  const [isOnline, setIsOnline] = useState(true);
  // Keep latest isOnline + queueCount in refs to avoid stale closures inside callbacks
  const isOnlineRef = useRef(isOnline);
  const queueCountRef = useRef(queueCount);

  useEffect(() => { isOnlineRef.current = isOnline; }, [isOnline]);
  useEffect(() => { queueCountRef.current = queueCount; }, [queueCount]);

  const updateQueueCount = useCallback(async () => {
    try {
      if (SQLiteModule) {
        const requests = await SQLiteModule.getQueuedRequests();
        setQueueCount(requests.length);
        queueCountRef.current = requests.length;
      }
    } catch (error) {
      console.error('Failed to get queue count:', error);
    }
  }, []);

  const syncQueue = useCallback(async () => {
    try {
      if (!SQLiteModule) return;

      const queuedRequests = await SQLiteModule.getQueuedRequests();

      for (const request of queuedRequests) {
        try {
          await apiClient.post('/requests/emergency', JSON.parse(request.data));
          await SQLiteModule.deleteRequest(request.id);
        } catch (error) {
          // Keep in queue for next sync attempt
          console.error('Failed to sync request:', error);
        }
      }

      await updateQueueCount();
    } catch (error) {
      console.error('Failed to sync queue:', error);
    }
  }, [updateQueueCount]);

  useEffect(() => {
    const unsubscribe = NetInfo.addEventListener(state => {
      const online = !!(state.isConnected && state.isInternetReachable);
      setIsOnline(online);

      if (online && queueCountRef.current > 0) {
        syncQueue();
      }
    });

    updateQueueCount();
    const interval = setInterval(updateQueueCount, 30000);

    return () => {
      unsubscribe();
      clearInterval(interval);
    };
    // syncQueue and updateQueueCount are stable (useCallback with no deps that change)
  }, [updateQueueCount, syncQueue]);

  return {queueCount, isOnline, syncQueue};
};

export default useOfflineQueue;
