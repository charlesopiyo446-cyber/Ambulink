/**
 * AMBULINK Sidebar Component
 * Navigation sidebar with role-based menu items
 */

import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { ROLES } from '@/utils/constants';

interface MenuItem {
  path: string;
  label: string;
  icon: string;
  roles: string[];
}

const ALL_STAFF = [ROLES.HOSPITAL_ADMIN, ROLES.FLEET_MANAGER, ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN];
const ALL_ROLES = [ROLES.CLIENT, ROLES.DISPATCHER, ROLES.DRIVER, ROLES.HOSPITAL_ADMIN, ROLES.FLEET_MANAGER, ROLES.HOSPITAL_SYSADMIN, ROLES.REPORT_ANALYST, ROLES.SUPER_ADMIN];

const menuItems: MenuItem[] = [
  // ── CLIENT menu ──────────────────────────────────────────────────
  {
    path: '/booking',
    label: 'Book Ambulance',
    icon: '🚑',
    roles: [ROLES.CLIENT],
  },
  {
    path: '/my-requests',
    label: 'My Requests',
    icon: '🚨',
    roles: [ROLES.CLIENT],
  },

  // ── DISPATCHER menu ──────────────────────────────────────────────
  {
    path: '/booking',
    label: 'New Booking',
    icon: '🚑',
    roles: [ROLES.DISPATCHER],
  },
  {
    path: '/my-requests',
    label: 'My Submissions',
    icon: '📋',
    roles: [ROLES.DISPATCHER],
  },

  // ── DRIVER menu ──────────────────────────────────────────────────
  {
    path: '/driver',
    label: 'Driver Console',
    icon: '🚑',
    roles: [ROLES.DRIVER],
  },
  {
    path: '/requests',
    label: 'Assignments',
    icon: '🗂️',
    roles: [ROLES.DRIVER],
  },
  {
    path: '/driver/earnings',
    label: 'Earnings',
    icon: '💰',
    roles: [ROLES.DRIVER],
  },

  // ── REPORT ANALYST menu ──────────────────────────────────────────
  {
    path: '/reports',
    label: 'Reports',
    icon: '📈',
    roles: [ROLES.REPORT_ANALYST],
  },
  {
    path: '/management/audit-log',
    label: 'Audit Log',
    icon: '📋',
    roles: [ROLES.REPORT_ANALYST],
  },

  // ── STAFF / ADMIN menu ───────────────────────────────────────────
  {
    path: '/dashboard',
    label: 'Dashboard',
    icon: '📊',
    roles: ALL_STAFF,
  },
  {
    path: '/live-map',
    label: 'Live Map',
    icon: '🗺️',
    roles: ALL_STAFF,
  },
  {
    path: '/requests',
    label: 'Requests',
    icon: '🚨',
    roles: [ROLES.HOSPITAL_ADMIN, ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },
  {
    path: '/requests/coordination',
    label: 'Coordination',
    icon: '🔀',
    roles: [ROLES.HOSPITAL_ADMIN, ROLES.FLEET_MANAGER, ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },
  {
    path: '/ambulances',
    label: 'Ambulances',
    icon: '🚑',
    roles: ALL_STAFF,
  },
  {
    path: '/drivers',
    label: 'Drivers',
    icon: '👨‍⚕️',
    roles: ALL_STAFF,
  },
  {
    path: '/reports',
    label: 'Reports',
    icon: '📈',
    roles: ALL_STAFF,
  },
  {
    path: '/management/deployments',
    label: 'Deployments',
    icon: '📡',
    roles: ALL_STAFF,
  },
  {
    path: '/management/users',
    label: 'Users',
    icon: '👥',
    roles: [ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },
  {
    path: '/management/scheduled-bookings',
    label: 'Bookings',
    icon: '📅',
    roles: [ROLES.HOSPITAL_ADMIN, ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },
  {
    path: '/management/fleet-health',
    label: 'Fleet Health',
    icon: '🔋',
    roles: [ROLES.FLEET_MANAGER, ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },
  {
    path: '/management/incidents',
    label: 'Incidents',
    icon: '⚠️',
    roles: [ROLES.FLEET_MANAGER, ROLES.HOSPITAL_ADMIN, ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },
  {
    path: '/management/tenants',
    label: 'Tenants',
    icon: '🏥',
    roles: [ROLES.SUPER_ADMIN],
  },
  {
    path: '/management/audit-log',
    label: 'Audit Log',
    icon: '📋',
    roles: [ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },
  {
    path: '/system-health',
    label: 'System Health',
    icon: '❤️',
    roles: [ROLES.SUPER_ADMIN],
  },
  {
    path: '/settings',
    label: 'Settings',
    icon: '⚙️',
    roles: [ROLES.HOSPITAL_SYSADMIN, ROLES.SUPER_ADMIN],
  },

  // ── SHARED (all roles) ───────────────────────────────────────────
  {
    path: '/help',
    label: 'Help & Support',
    icon: '❓',
    roles: ALL_ROLES,
  },
];

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ collapsed, onToggle }) => {
  const location = useLocation();
  const { user } = useAuthStore();

  const filteredMenuItems = menuItems.filter((item) =>
    item.roles.includes(user?.role || '')
  );

  return (
    <aside
      className={`bg-gray-900 text-white transition-all duration-300 ${
        collapsed ? 'w-16' : 'w-64'
      } min-h-screen flex flex-col`}
    >
      {/* Logo */}
      <div className="p-4 flex items-center justify-between border-b border-gray-800">
        {!collapsed && (
          <div className="flex items-center space-x-2">
            <span className="text-2xl">🚑</span>
            <span className="text-xl font-bold text-primary">AMBULINK</span>
          </div>
        )}
        <button
          onClick={onToggle}
          className="p-2 rounded hover:bg-gray-800 transition-colors"
        >
          {collapsed ? '→' : '←'}
        </button>
      </div>

      {/* Navigation */}
      <nav className="flex-1 py-4">
        {filteredMenuItems.map((item, idx) => {
          const isActive = location.pathname.startsWith(item.path);
          return (
            <Link
              key={`${item.path}-${idx}`}
              to={item.path}
              className={`flex items-center px-4 py-3 transition-colors ${
                isActive
                  ? 'bg-primary text-white'
                  : 'text-gray-300 hover:bg-gray-800'
              }`}
              title={collapsed ? item.label : undefined}
            >
              <span className="text-xl">{item.icon}</span>
              {!collapsed && <span className="ml-3">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* User Info */}
      {!collapsed && user && (
        <div className="p-4 border-t border-gray-800">
          <div className="text-sm text-gray-400">Logged in as</div>
          <div className="font-medium truncate">{user.fullName}</div>
          <div className="text-xs text-gray-500 capitalize">{user.role.replace('_', ' ')}</div>
        </div>
      )}
    </aside>
  );
};

export default Sidebar;
