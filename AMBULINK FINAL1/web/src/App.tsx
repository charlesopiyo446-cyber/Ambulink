/**
 * AMBULINK Web Dashboard
 * Main Application Component
 */

import React, { useEffect } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import { websocketService } from '@/services/websocketService';
import { armAlarm } from '@/utils/alarm';

// Layout
import Layout from '@/components/layout/Layout';

// Pages
import LoginPage from '@/pages/auth/LoginPage';
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage';
import RegisterPage from '@/pages/auth/RegisterPage';
import DashboardPage from '@/pages/dashboard/DashboardPage';
import LiveMapPage from '@/pages/dashboard/LiveMapPage';
import RequestsPage from '@/pages/requests/RequestsPage';
import RequestDetailPage from '@/pages/requests/RequestDetailPage';
import CoordinationPage from '@/pages/requests/CoordinationPage';
import AmbulancesPage from '@/pages/ambulances/AmbulancesPage';
import AmbulanceDetailPage from '@/pages/ambulances/AmbulanceDetailPage';
import DriversPage from '@/pages/drivers/DriversPage';
import DriverDetailPage from '@/pages/drivers/DriverDetailPage';
import ReportsPage from '@/pages/reports/ReportsPage';
import DispatchReportPage from '@/pages/reports/DispatchReportPage';
import DriverPerformancePage from '@/pages/reports/DriverPerformancePage';
import SLAReportPage from '@/pages/reports/SLAReportPage';
import FinancialReportPage from '@/pages/reports/FinancialReportPage';
import TripHistoryPage from '@/pages/reports/TripHistoryPage';
import TenantManagementPage from '@/pages/management/TenantManagementPage';
import UserManagementPage from '@/pages/management/UserManagementPage';
import DeploymentPage from '@/pages/management/DeploymentPage';
import SettingsPage from '@/pages/management/SettingsPage';
import FleetHealthPage from '@/pages/management/FleetHealthPage';
import AuditLogPage from '@/pages/management/AuditLogPage';
import ScheduledBookingsPage from '@/pages/management/ScheduledBookingsPage';
import IncidentReportsPage from '@/pages/management/IncidentReportsPage';
import ProfilePage from '@/pages/profile/ProfilePage';
import SystemHealthPage from '@/pages/system/SystemHealthPage';
import BookingPage from '@/pages/client/BookingPage';
import TrackingPage from '@/pages/client/TrackingPage';
import MyRequestsPage from '@/pages/client/MyRequestsPage';
import DriverConsolePage from '@/pages/driver/DriverConsolePage';
import DriverEarningsPage from '@/pages/driver/DriverEarningsPage';
import NotificationsPage from '@/pages/notifications/NotificationsPage';
import HelpSupportPage from '@/pages/common/HelpSupportPage';
import Toast from '@/components/ui/Toast';

// Protected Route Component
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated } = useAuthStore();
  return isAuthenticated ? <>{children}</> : <Navigate to="/login" />;
};

// Role Guard — redirects to appropriate landing page if user lacks required role
const RoleGuard: React.FC<{ children: React.ReactNode; roles: string[] }> = ({ children, roles }) => {
  const { user } = useAuthStore();
  if (!user) return <Navigate to="/login" />;
  if (!roles.includes(user.role)) {
    if (user.role === 'client') return <Navigate to="/my-requests" />;
    if (user.role === 'dispatcher') return <Navigate to="/my-requests" />;
    if (user.role === 'driver') return <Navigate to="/driver" />;
    if (user.role === 'report_analyst') return <Navigate to="/reports" />;
    return <Navigate to="/dashboard" />;
  }
  return <>{children}</>;
};

// Role-aware default landing page
const DefaultRedirect: React.FC = () => {
  const { user } = useAuthStore();
  if (user?.role === 'client') return <Navigate to="/my-requests" />;
  if (user?.role === 'dispatcher') return <Navigate to="/my-requests" />;
  if (user?.role === 'driver') return <Navigate to="/driver" />;
  if (user?.role === 'report_analyst') return <Navigate to="/reports" />;
  return <Navigate to="/dashboard" />;
};

function App() {
  const { isAuthenticated, token, actingTenantId } = useAuthStore();

  // Spec Section 4.12: arm the audible alarm so a new-emergency WebSocket event
  // can play through the browser's autoplay block after the first user gesture.
  useEffect(() => { armAlarm(); }, []);

  // Connect WebSocket when authenticated
  useEffect(() => {
    if (isAuthenticated && token) {
      websocketService.connect(token);
    }

    return () => {
      websocketService.disconnect();
    };
  }, [isAuthenticated, token]);

  // Super-admin: (un)watch the selected tenant's realtime channel whenever the
  // tenant context changes, so the live map tracks the chosen tenant's deployments.
  useEffect(() => {
    if (isAuthenticated) websocketService.watchTenant(actingTenantId ?? null);
  }, [isAuthenticated, actingTenantId]);

  return (
    <Router>
      <Toast />
      <Routes>
        {/* Public Routes */}
        <Route path="/login" element={<LoginPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage />} />

        {/* Protected Routes */}
        <Route
          path="/*"
          element={
            <ProtectedRoute>
              <Layout>
                <Routes>
                  <Route path="/" element={<DefaultRedirect />} />

                  {/* Dashboard + Map */}
                  <Route path="/dashboard" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><DashboardPage /></RoleGuard>} />
                  <Route path="/live-map"  element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><LiveMapPage /></RoleGuard>} />

                  {/* Requests */}
                  <Route path="/requests/coordination" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><CoordinationPage /></RoleGuard>} />
                  <Route path="/requests/:id" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin','driver']}><RequestDetailPage /></RoleGuard>} />
                  <Route path="/requests"    element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin','driver']}><RequestsPage /></RoleGuard>} />

                  {/* Ambulances */}
                  <Route path="/ambulances/:id" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><AmbulanceDetailPage /></RoleGuard>} />
                  <Route path="/ambulances"    element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><AmbulancesPage /></RoleGuard>} />

                  {/* Drivers */}
                  <Route path="/drivers/:id" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><DriverDetailPage /></RoleGuard>} />
                  <Route path="/drivers"    element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><DriversPage /></RoleGuard>} />

                  {/* Reports — report_analyst has read-only access */}
                  <Route path="/reports/dispatch"  element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin','report_analyst']}><DispatchReportPage /></RoleGuard>} />
                  <Route path="/reports/driver"    element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin','report_analyst']}><DriverPerformancePage /></RoleGuard>} />
                  <Route path="/reports/sla"       element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','super_admin','report_analyst']}><SLAReportPage /></RoleGuard>} />
                  <Route path="/reports/financial" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','super_admin','report_analyst']}><FinancialReportPage /></RoleGuard>} />
                  <Route path="/reports/trip"      element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin','report_analyst']}><TripHistoryPage /></RoleGuard>} />
                  <Route path="/reports"           element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin','report_analyst']}><ReportsPage /></RoleGuard>} />
                  
                  {/* Management — role-gated */}
                  <Route path="/management/tenants" element={<RoleGuard roles={['super_admin']}><TenantManagementPage /></RoleGuard>} />
                  <Route path="/management/users" element={<RoleGuard roles={['hospital_sysadmin','super_admin']}><UserManagementPage /></RoleGuard>} />
                  <Route path="/management/deployments" element={<RoleGuard roles={['super_admin']}><DeploymentPage /></RoleGuard>} />
                  <Route path="/management/fleet-health" element={<RoleGuard roles={['fleet_manager','hospital_sysadmin','super_admin']}><FleetHealthPage /></RoleGuard>} />
                  <Route path="/management/audit-log" element={<RoleGuard roles={['hospital_sysadmin','super_admin','report_analyst']}><AuditLogPage /></RoleGuard>} />
                  <Route path="/management/scheduled-bookings" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','fleet_manager','super_admin']}><ScheduledBookingsPage /></RoleGuard>} />
                  <Route path="/management/incidents" element={<RoleGuard roles={['hospital_admin','hospital_sysadmin','super_admin']}><IncidentReportsPage /></RoleGuard>} />
                  <Route path="/settings" element={<RoleGuard roles={['hospital_sysadmin','super_admin']}><SettingsPage /></RoleGuard>} />
                  
                  {/* Driver console (web parity with mobile driver app) */}
                  <Route path="/driver" element={<RoleGuard roles={['driver']}><DriverConsolePage /></RoleGuard>} />
                  <Route path="/driver/earnings" element={<RoleGuard roles={['driver']}><DriverEarningsPage /></RoleGuard>} />

                  {/* Client & Dispatcher pages */}
                  <Route path="/booking" element={<RoleGuard roles={['client','dispatcher']}><BookingPage /></RoleGuard>} />
                  <Route path="/my-requests" element={<RoleGuard roles={['client','dispatcher']}><MyRequestsPage /></RoleGuard>} />
                  <Route path="/track/:id" element={<RoleGuard roles={['client','dispatcher']}><TrackingPage /></RoleGuard>} />

                  {/* System */}
                  <Route path="/system-health" element={<RoleGuard roles={['super_admin']}><SystemHealthPage /></RoleGuard>} />

                  {/* Notifications */}
                  <Route path="/notifications" element={<NotificationsPage />} />

                  {/* Help & Support */}
                  <Route path="/help" element={<HelpSupportPage />} />

                  {/* Profile */}
                  <Route path="/profile" element={<ProfilePage />} />
                </Routes>
              </Layout>
            </ProtectedRoute>
          }
        />
      </Routes>
    </Router>
  );
}

export default App;
