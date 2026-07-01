/**
 * AMBULINK Dashboard Layout
 * Responsive sidebar (collapses to overlay on mobile), notifications bell.
 */

import React, { useState, useEffect, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import apiClient from '@/services/apiClient';
import { websocketService, WsStatus } from '@/services/websocketService';
import EmergencyAlertModal from '@/components/emergency/EmergencyAlertModal';
import TenantSwitcher from '@/components/layout/TenantSwitcher';

interface LayoutProps {
  children: React.ReactNode;
}

interface Notification {
  id: number;
  notificationType: string;
  title: string;
  message: string;
  readStatus: number; // 0 = unread, 1 = read (backend field)
  createdAt: string;
}

const Layout: React.FC<LayoutProps> = ({ children }) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout, actingTenantId, actingTenantName, clearActingTenant } = useAuthStore();

  // On mobile (<768 px) the sidebar starts closed; on desktop it starts open.
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [isMobile, setIsMobile] = useState(() => window.innerWidth < 768);

  // WebSocket connection status
  const [wsStatus, setWsStatus] = useState<WsStatus>(websocketService.status);
  useEffect(() => websocketService.onStatus(setWsStatus), []);

  // Notifications
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const notifRef = useRef<HTMLDivElement>(null);

  // Track viewport width for responsive sidebar
  useEffect(() => {
    const onResize = () => {
      const mobile = window.innerWidth < 768;
      setIsMobile(mobile);
      if (!mobile) setSidebarOpen(true);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  // Auto-close sidebar when navigating on mobile
  useEffect(() => {
    if (isMobile) setSidebarOpen(false);
  }, [location.pathname, isMobile]);

  // Close notification dropdown when clicking outside
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setShowNotifications(false);
      }
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  // Fetch notifications on mount and poll every 60 s
  const fetchNotifications = async () => {
    try {
      const res = await apiClient.get('/notifications?limit=20');
      const list: Notification[] = res.data?.data?.notifications || [];
      setNotifications(list);
      setUnreadCount(res.data?.data?.unread ?? list.filter(n => !n.readStatus).length);
    } catch {
      // Non-critical — silently ignore
    }
  };

  useEffect(() => {
    fetchNotifications();
    const interval = setInterval(fetchNotifications, 60000);
    return () => clearInterval(interval);
  }, []);

  const markAllRead = async () => {
    try {
      await apiClient.patch('/notifications/read-all');
      setNotifications(prev => prev.map(n => ({ ...n, readStatus: 1 })));
      setUnreadCount(0);
    } catch { /* ignore */ }
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const ALL_NAV = [
    // ── Operational ────────────────────────────────────────────────────────────
    { name: 'Dashboard',          href: '/dashboard',                    icon: '📊', roles: ['hospital_admin','hospital_sysadmin','fleet_manager','super_admin'] },
    { name: 'Live Map',           href: '/live-map',                     icon: '🗺️', roles: ['hospital_admin','hospital_sysadmin','fleet_manager','super_admin'] },
    { name: 'Requests',           href: '/requests',                     icon: '🚨', roles: ['hospital_admin','hospital_sysadmin','fleet_manager','super_admin','driver'] },
    { name: 'Ambulances',         href: '/ambulances',                   icon: '🚑', roles: ['hospital_admin','hospital_sysadmin','fleet_manager','super_admin'] },
    { name: 'Drivers',            href: '/drivers',                      icon: '👨‍⚕️', roles: ['hospital_admin','hospital_sysadmin','fleet_manager','super_admin'] },
    { name: 'Reports',            href: '/reports',                      icon: '📈', roles: ['hospital_admin','hospital_sysadmin','fleet_manager','super_admin'] },
    // ── Management ─────────────────────────────────────────────────────────────
    { name: 'Fleet Health',       href: '/management/fleet-health',      icon: '🔧', roles: ['fleet_manager','hospital_sysadmin','super_admin'] },
    { name: 'Scheduled Bookings', href: '/management/scheduled-bookings',icon: '📅', roles: ['hospital_admin','hospital_sysadmin','fleet_manager','super_admin'] },
    { name: 'Incidents',          href: '/management/incidents',         icon: '⚠️', roles: ['hospital_admin','hospital_sysadmin','super_admin'] },
    { name: 'Users',              href: '/management/users',             icon: '👥', roles: ['hospital_sysadmin','super_admin'] },
    { name: 'Audit Log',          href: '/management/audit-log',         icon: '📋', roles: ['hospital_sysadmin','super_admin'] },
    { name: 'Tenants',            href: '/management/tenants',           icon: '🏥', roles: ['super_admin'] },
    { name: 'Deployments',        href: '/management/deployments',       icon: '🚀', roles: ['super_admin'] },
    { name: 'System Health',      href: '/system-health',                icon: '💊', roles: ['super_admin'] },
    { name: 'Settings',           href: '/settings',                     icon: '⚙️', roles: ['hospital_sysadmin','super_admin'] },
    // ── Client ─────────────────────────────────────────────────────────────────
    { name: 'My Requests',        href: '/my-requests',                  icon: '🚨', roles: ['client'] },
    { name: 'Book Ambulance',     href: '/booking',                      icon: '📱', roles: ['client'] },
  ];

  const navigation = ALL_NAV.filter(item =>
    user?.role ? item.roles.includes(user.role) : false
  );

  const isActive = (href: string) =>
    href === '/reports'
      ? location.pathname === '/reports' || location.pathname.startsWith('/reports/')
      : location.pathname.startsWith(href);

  return (
    <div className="min-h-screen bg-gray-100">
      {/* Mobile overlay backdrop — closes sidebar on tap */}
      {isMobile && sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black bg-opacity-40"
          onClick={() => setSidebarOpen(false)}
          aria-label="Close menu"
        />
      )}

      {/* Sidebar */}
      <div
        className={`fixed inset-y-0 left-0 z-50 w-64 bg-white shadow-lg flex flex-col transform transition-transform duration-300 ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* Logo + close button (mobile only) */}
        <div className="flex-shrink-0 flex items-center justify-between h-16 px-6 border-b">
          <div className="flex items-center space-x-2">
            <span className="text-2xl">🚑</span>
            <span className="text-xl font-bold text-red-600">AMBULINK</span>
          </div>
          {isMobile && (
            <button
              onClick={() => setSidebarOpen(false)}
              className="text-gray-400 hover:text-gray-600 p-1"
              aria-label="Close sidebar"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          )}
        </div>

        {/* Navigation — scrolls independently so every item (e.g. Tenants for a
            super_admin) stays reachable on short viewports / small screens. */}
        <nav className="flex-1 min-h-0 overflow-y-auto mt-6 px-3 pb-4">
          {navigation.map((item) => (
            <Link
              key={item.name}
              to={item.href}
              className={`flex items-center px-3 py-2 mb-1 rounded-lg transition-colors ${
                isActive(item.href)
                  ? 'bg-red-50 text-red-600'
                  : 'text-gray-700 hover:bg-gray-50'
              }`}
            >
              <span className="text-xl mr-3">{item.icon}</span>
              <span className="font-medium">{item.name}</span>
            </Link>
          ))}
        </nav>

        {/* User Section — pinned below the scrollable nav (flex child, not absolute) */}
        <div className="flex-shrink-0 p-4 border-t">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3 min-w-0">
              <div className="w-10 h-10 flex-shrink-0 bg-red-100 rounded-full flex items-center justify-center">
                <span className="text-red-600 font-bold">
                  {user?.fullName?.charAt(0) ?? '?'}
                </span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-gray-900 truncate">
                  {user?.fullName}
                </p>
                <p className="text-xs text-gray-500 truncate">
                  {user?.role?.replace(/_/g, ' ')}
                </p>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="flex-shrink-0 ml-2 text-gray-400 hover:text-red-600"
              title="Logout"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"
                />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {/* Main Content */}
      <div className={`transition-all duration-300 ${sidebarOpen && !isMobile ? 'ml-64' : 'ml-0'}`}>
        {/* Top Bar */}
        <div className="bg-white shadow-sm h-16 flex items-center justify-between px-4 md:px-6 sticky top-0 z-30">
          {/* Hamburger */}
          <button
            onClick={() => setSidebarOpen(!sidebarOpen)}
            className="text-gray-500 hover:text-gray-700 p-2 rounded-lg hover:bg-gray-100"
            aria-label="Toggle menu"
          >
            <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          {/* Super-admin tenant context switcher (left of the top bar) */}
          <div className="flex-1 px-2 md:px-4">
            <TenantSwitcher />
          </div>

          {/* Right icons */}
          <div className="flex items-center space-x-2">

            {/* WebSocket / server connection status pill */}
            {wsStatus !== 'connected' && (
              <button
                onClick={() => websocketService.reconnect()}
                title="Click to reconnect"
                className={`hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium border transition-colors ${
                  wsStatus === 'connecting'
                    ? 'bg-yellow-50 border-yellow-200 text-yellow-700'
                    : 'bg-red-50 border-red-200 text-red-600 hover:bg-red-100'
                }`}
              >
                <span className={`w-2 h-2 rounded-full ${
                  wsStatus === 'connecting' ? 'bg-yellow-400 animate-pulse' : 'bg-red-500'
                }`} />
                {wsStatus === 'connecting' ? 'Connecting…' : 'Disconnected — tap to retry'}
              </button>
            )}
            {wsStatus === 'connected' && (
              <span
                title="Live connection active"
                className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 border border-green-200 text-green-700"
              >
                <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                Live
              </span>
            )}

            {/* Notifications Bell */}
            <div className="relative" ref={notifRef}>
              <button
                onClick={() => {
                  setShowNotifications(v => !v);
                  if (!showNotifications && unreadCount > 0) markAllRead();
                }}
                className="relative p-2 text-gray-500 hover:text-gray-700 rounded-lg hover:bg-gray-100"
                aria-label="Notifications"
              >
                <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
                  />
                </svg>
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 flex items-center justify-center w-4 h-4 text-xs font-bold text-white bg-red-500 rounded-full">
                    {unreadCount > 9 ? '9+' : unreadCount}
                  </span>
                )}
              </button>

              {/* Notifications dropdown */}
              {showNotifications && (
                <div className="absolute right-0 mt-2 w-80 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden z-50">
                  <div className="flex items-center justify-between px-4 py-3 border-b">
                    <h3 className="font-semibold text-gray-800">Notifications</h3>
                    {notifications.some(n => !n.readStatus) && (
                      <button onClick={markAllRead} className="text-xs text-red-500 hover:text-red-700">
                        Mark all read
                      </button>
                    )}
                  </div>

                  <div className="max-h-80 overflow-y-auto divide-y divide-gray-50">
                    {notifications.length === 0 ? (
                      <div className="px-4 py-8 text-center text-gray-400 text-sm">
                        No notifications yet
                      </div>
                    ) : (
                      notifications.slice(0, 15).map(n => (
                        <div
                          key={n.id}
                          className={`px-4 py-3 hover:bg-gray-50 transition-colors ${!n.readStatus ? 'bg-red-50' : ''}`}
                        >
                          <div className="flex items-start gap-3">
                            <div className={`flex-shrink-0 w-2 h-2 rounded-full mt-2 ${!n.readStatus ? 'bg-red-500' : 'bg-gray-200'}`} />
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium text-gray-800 truncate">{n.title}</p>
                              <p className="text-xs text-gray-500 mt-0.5 line-clamp-2">{n.message}</p>
                              <p className="text-xs text-gray-400 mt-1">
                                {new Date(n.createdAt).toLocaleString()}
                              </p>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>

                  <div className="border-t px-4 py-2 bg-gray-50">
                    <Link
                      to="/notifications"
                      className="text-xs text-red-600 hover:text-red-800 font-medium"
                      onClick={() => setShowNotifications(false)}
                    >
                      View all notifications →
                    </Link>
                  </div>
                </div>
              )}
            </div>

            {/* Profile */}
            <Link
              to="/profile"
              className="p-2 text-gray-500 hover:text-gray-700 rounded-lg hover:bg-gray-100"
              title="Profile"
            >
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
            </Link>
          </div>
        </div>

        {/* Super-admin tenant context banner — makes it unmistakable that the SA is
            viewing/managing one tenant's data, with a one-click exit. */}
        {user?.role === 'super_admin' && actingTenantId && (
          <div className="bg-red-600 text-white px-4 md:px-6 py-2 flex items-center justify-between text-sm">
            <span className="font-medium truncate">
              🏥 Acting as tenant: <span className="font-semibold">{actingTenantName}</span> — you have full access to this tenant's system
            </span>
            <button
              onClick={clearActingTenant}
              className="ml-3 flex-shrink-0 px-3 py-1 rounded-md bg-white/20 hover:bg-white/30 font-medium"
            >
              Exit tenant
            </button>
          </div>
        )}

        {/* Page Content */}
        <main className="p-4 md:p-6">{children}</main>
      </div>

      {/* Global emergency interrupt — pops Accept/Decline + live map over any page */}
      <EmergencyAlertModal />
    </div>
  );
};

export default Layout;
