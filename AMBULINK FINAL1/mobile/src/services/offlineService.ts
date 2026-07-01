import NetInfo from '@react-native-community/netinfo';
import AsyncStorage from '@react-native-async-storage/async-storage';
import apiClient from './api';

const GPS_QUEUE_KEY = 'ambulink_gps_queue';
const REQUEST_QUEUE_KEY = 'ambulink_request_queue';
const STATUS_QUEUE_KEY = 'ambulink_status_queue';
const MAX_GPS_QUEUE = 100;
// A queued request that keeps failing must eventually be dropped, otherwise a
// "poison" item (e.g. one that always 4xx-es) is re-posted on every reconnect
// forever. 4xx = client error (won't ever succeed); cap transient retries too.
const MAX_REQUEST_RETRIES = 10;
const isClientError = (err: any) => {
  const s = err?.response?.status;
  return typeof s === 'number' && s >= 400 && s < 500;
};

interface QueuedRequest {
  queueId: string;
  action: 'request_create';
  payload: any;
  queuedAt: number;
  retryCount: number;
}

class OfflineService {
  private syncInProgress = false;

  // ── Client offline emergency request queue (AsyncStorage-backed) ────────────

  async queueRequest(requestData: any): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(REQUEST_QUEUE_KEY);
      const queue: QueuedRequest[] = raw ? JSON.parse(raw) : [];
      queue.push({
        queueId: `req_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        action: 'request_create',
        payload: requestData,
        queuedAt: Date.now(),
        retryCount: 0,
      });
      await AsyncStorage.setItem(REQUEST_QUEUE_KEY, JSON.stringify(queue));
    } catch (error) {
      console.error('Failed to queue request:', error);
      throw error;
    }
  }

  async getQueuedRequests(): Promise<QueuedRequest[]> {
    try {
      const raw = await AsyncStorage.getItem(REQUEST_QUEUE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  async syncQueue(): Promise<{success: number; failed: number}> {
    if (this.syncInProgress) return { success: 0, failed: 0 };

    const netInfo = await NetInfo.fetch();
    if (!netInfo.isConnected || !netInfo.isInternetReachable) return { success: 0, failed: 0 };

    this.syncInProgress = true;
    let successCount = 0;
    let failedCount = 0;

    try {
      const queue = await this.getQueuedRequests();
      const remaining: QueuedRequest[] = [];

      for (const item of queue) {
        try {
          // Send the stable queueId as an idempotency key so a replay (server
          // created the request but the response was lost) is de-duplicated by
          // the backend instead of dispatching a second ambulance.
          await apiClient.post('/requests/emergency', { ...item.payload, idempotencyKey: item.queueId });
          successCount++;
        } catch (err) {
          item.retryCount = (item.retryCount || 0) + 1;
          failedCount++;
          // Drop poison items: a 4xx will never succeed on retry, and a
          // transiently-failing item is abandoned once it hits the retry cap —
          // so it can't be re-posted forever on every reconnect.
          if (isClientError(err) || item.retryCount >= MAX_REQUEST_RETRIES) {
            console.warn('Dropping un-postable queued request', item.queueId, item.retryCount);
            continue;
          }
          remaining.push(item);
        }
      }
      await AsyncStorage.setItem(REQUEST_QUEUE_KEY, JSON.stringify(remaining));
    } catch (error) {
      console.error('Sync queue error:', error);
    } finally {
      this.syncInProgress = false;
    }

    return { success: successCount, failed: failedCount };
  }

  startAutoSync(): () => void {
    const unsubscribe = NetInfo.addEventListener(async state => {
      if (state.isConnected && state.isInternetReachable) {
        // Drain all queues on reconnect. Sequential await because the three share the
        // syncInProgress guard — chaining lets each run once the previous releases it.
        await this.syncQueue().catch(() => {});
        await this.syncStatusQueue().catch(() => {});
        await this.syncGpsQueue().catch(() => {});
      }
    });
    return unsubscribe;
  }

  async hasQueuedRequests(): Promise<boolean> {
    const requests = await this.getQueuedRequests();
    return requests.length > 0;
  }

  async clearQueue(): Promise<void> {
    await AsyncStorage.removeItem(REQUEST_QUEUE_KEY);
  }

  // ── GPS offline queue (AsyncStorage-backed, max 100 updates) ─────────────

  async queueGpsUpdate(update: {
    ambulanceId: number;
    lat: number;
    lng: number;
    heading: number;
    speed_kmh: number;
    accuracy_m: number;
    ts: number;
  }): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(GPS_QUEUE_KEY);
      const queue: any[] = raw ? JSON.parse(raw) : [];
      queue.push(update);
      // Keep only the newest MAX_GPS_QUEUE entries
      const trimmed = queue.slice(-MAX_GPS_QUEUE);
      await AsyncStorage.setItem(GPS_QUEUE_KEY, JSON.stringify(trimmed));
    } catch (_) {}
  }

  async syncGpsQueue(): Promise<{ synced: number }> {
    if (this.syncInProgress) return { synced: 0 };
    const netInfo = await NetInfo.fetch();
    if (!netInfo.isConnected || !netInfo.isInternetReachable) return { synced: 0 };

    this.syncInProgress = true;
    let synced = 0;
    try {
      const raw = await AsyncStorage.getItem(GPS_QUEUE_KEY);
      const queue: any[] = raw ? JSON.parse(raw) : [];
      if (queue.length === 0) return { synced: 0 };

      // Send updates one by one in timestamp order
      const remaining: any[] = [];
      for (const update of queue) {
        try {
          await apiClient.post('/location/update', update);
          synced++;
        } catch (err) {
          // A 4xx (e.g. 422 rejected/stale ping) will never succeed — drop it.
          // Only re-queue transient network/5xx failures.
          if (!isClientError(err)) remaining.push(update);
        }
      }
      await AsyncStorage.setItem(GPS_QUEUE_KEY, JSON.stringify(remaining));
    } catch (_) {} finally {
      this.syncInProgress = false;
    }
    return { synced };
  }

  async getGpsQueueLength(): Promise<number> {
    try {
      const raw = await AsyncStorage.getItem(GPS_QUEUE_KEY);
      return raw ? JSON.parse(raw).length : 0;
    } catch (_) {
      return 0;
    }
  }

  // ── Trip-status offline queue (AsyncStorage-backed) ──────────────────────────
  // A driver tapping "Patient On Board" / "Complete" during a network blip must NOT
  // lose that transition (the backend trip state would diverge from reality). Queue it
  // and replay on reconnect with a stable idempotencyKey so a replay is a safe no-op.

  async queueStatusUpdate(update: { requestId: number | string; status: string }): Promise<void> {
    try {
      const raw = await AsyncStorage.getItem(STATUS_QUEUE_KEY);
      const queue: any[] = raw ? JSON.parse(raw) : [];
      queue.push({
        queueId: `st_${Date.now()}_${Math.random().toString(36).slice(2)}`,
        requestId: update.requestId,
        status: update.status,
        queuedAt: Date.now(),
        retryCount: 0,
      });
      await AsyncStorage.setItem(STATUS_QUEUE_KEY, JSON.stringify(queue));
    } catch (_) {}
  }

  async syncStatusQueue(): Promise<{ synced: number }> {
    if (this.syncInProgress) return { synced: 0 };
    const netInfo = await NetInfo.fetch();
    if (!netInfo.isConnected || !netInfo.isInternetReachable) return { synced: 0 };

    this.syncInProgress = true;
    let synced = 0;
    try {
      const raw = await AsyncStorage.getItem(STATUS_QUEUE_KEY);
      const queue: any[] = raw ? JSON.parse(raw) : [];
      if (queue.length === 0) return { synced: 0 };
      // Replay in order — trip transitions are sequential (en_route→on_scene→…).
      const remaining: any[] = [];
      for (const item of queue) {
        try {
          await apiClient.patch(`/requests/${item.requestId}/driver-status`, { status: item.status, idempotencyKey: item.queueId });
          synced++;
        } catch (err) {
          item.retryCount = (item.retryCount || 0) + 1;
          // 4xx (invalid transition) never succeeds; abandon transient failures at the cap.
          if (isClientError(err) || item.retryCount >= MAX_REQUEST_RETRIES) continue;
          remaining.push(item);
        }
      }
      await AsyncStorage.setItem(STATUS_QUEUE_KEY, JSON.stringify(remaining));
    } catch (_) {} finally {
      this.syncInProgress = false;
    }
    return { synced };
  }

  async getStatusQueueLength(): Promise<number> {
    try {
      const raw = await AsyncStorage.getItem(STATUS_QUEUE_KEY);
      return raw ? JSON.parse(raw).length : 0;
    } catch (_) {
      return 0;
    }
  }
}

export default new OfflineService();
