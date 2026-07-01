/**
 * Notifications inbox — mirrors the mobile NotificationsScreen.
 */

import React, { useState, useEffect, useCallback } from 'react';
import apiClient from '@/services/apiClient';

interface Notification {
  id: number;
  notificationType: string;
  title: string;
  message: string;
  readStatus: number; // 0 = unread, 1 = read
  createdAt: string;
}

const TYPE_ICON: Record<string, string> = {
  // Backend / web-native types
  dispatch_request: '🚨',
  request_accepted: '✅',
  request_cancelled: '❌',
  no_units_available: '⚠️',
  booking_reminder: '📅',
  driver_status: '🚑',
  incident: '🚨',
  broadcast: '📢',
  // Mobile-native types (aliases)
  emergency: '🚨',
  booking: '📅',
  assignment: '👤',
  completion: '✅',
  payment: '💰',
  system: '🔔',
  fleet: '🚑',
  default: '🔔',
};

const NotificationsPage: React.FC = () => {
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(true);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [filter, setFilter] = useState<'all' | 'unread'>('all');

  const fetchPage = useCallback(async (p: number, reset = false) => {
    try {
      setLoading(true);
      const res = await apiClient.get(`/notifications?page=${p}&limit=20`);
      const list: Notification[] = res.data?.data?.notifications || [];
      const total: number = res.data?.data?.total ?? 0;
      const merged = reset ? list : [...notifications, ...list];
      setNotifications(merged);
      setHasMore(merged.length < total);
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [notifications.length]);

  useEffect(() => {
    fetchPage(1, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markRead = async (id: number) => {
    try {
      await apiClient.patch(`/notifications/${id}/read`);
      setNotifications(prev => prev.map(n => n.id === id ? { ...n, readStatus: 1 } : n));
    } catch { /* ignore */ }
  };

  const markAllRead = async () => {
    try {
      await apiClient.patch('/notifications/read-all');
      setNotifications(prev => prev.map(n => ({ ...n, readStatus: 1 })));
    } catch { /* ignore */ }
  };

  const displayed = filter === 'unread'
    ? notifications.filter(n => !n.readStatus)
    : notifications;

  const unreadCount = notifications.filter(n => !n.readStatus).length;

  return (
    <div className="max-w-2xl mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">Notifications</h1>
          {unreadCount > 0 && (
            <p className="text-sm text-gray-500 mt-0.5">{unreadCount} unread</p>
          )}
        </div>
        <div className="flex items-center gap-3">
          {/* Filter tabs */}
          <div className="flex bg-gray-100 rounded-lg p-1">
            {(['all', 'unread'] as const).map(f => (
              <button
                key={f}
                onClick={() => setFilter(f)}
                className={`px-3 py-1 rounded-md text-sm font-medium transition-colors capitalize ${
                  filter === f ? 'bg-white text-gray-800 shadow-sm' : 'text-gray-500 hover:text-gray-700'
                }`}
              >
                {f}
              </button>
            ))}
          </div>
          {unreadCount > 0 && (
            <button
              onClick={markAllRead}
              className="text-sm text-red-600 hover:text-red-800 font-medium"
            >
              Mark all read
            </button>
          )}
        </div>
      </div>

      {/* List */}
      <div className="bg-white rounded-xl shadow-sm border border-gray-100 overflow-hidden">
        {loading && notifications.length === 0 ? (
          <div className="py-12 flex justify-center">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-red-500" />
          </div>
        ) : displayed.length === 0 ? (
          <div className="py-16 text-center">
            <p className="text-4xl mb-3">🔔</p>
            <p className="text-gray-500 font-medium">
              {filter === 'unread' ? 'No unread notifications' : 'No notifications yet'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-gray-50">
            {displayed.map(n => (
              <div
                key={n.id}
                onClick={() => !n.readStatus && markRead(n.id)}
                className={`flex items-start gap-4 px-5 py-4 cursor-pointer transition-colors hover:bg-gray-50 ${
                  !n.readStatus ? 'bg-red-50 hover:bg-red-100/60' : ''
                }`}
              >
                {/* Icon */}
                <div className="flex-shrink-0 w-10 h-10 rounded-full bg-white border border-gray-100 flex items-center justify-center text-lg shadow-sm">
                  {TYPE_ICON[n.notificationType] || TYPE_ICON.default}
                </div>

                {/* Content */}
                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <p className={`text-sm font-medium truncate ${!n.readStatus ? 'text-gray-900' : 'text-gray-700'}`}>
                      {n.title}
                    </p>
                    <span className="flex-shrink-0 text-xs text-gray-400">
                      {new Date(n.createdAt).toLocaleDateString('en-UG', {
                        month: 'short', day: 'numeric',
                        hour: '2-digit', minute: '2-digit',
                      })}
                    </span>
                  </div>
                  <p className="text-sm text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                </div>

                {/* Unread dot */}
                {!n.readStatus && (
                  <div className="flex-shrink-0 w-2 h-2 rounded-full bg-red-500 mt-2" />
                )}
              </div>
            ))}
          </div>
        )}

        {/* Load more */}
        {hasMore && !loading && displayed.length > 0 && (
          <div className="px-5 py-4 border-t bg-gray-50">
            <button
              onClick={() => {
                const next = page + 1;
                setPage(next);
                fetchPage(next);
              }}
              className="w-full text-sm text-red-600 hover:text-red-800 font-medium"
            >
              Load more
            </button>
          </div>
        )}

        {loading && notifications.length > 0 && (
          <div className="py-4 flex justify-center">
            <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-red-400" />
          </div>
        )}
      </div>
    </div>
  );
};

export default NotificationsPage;
