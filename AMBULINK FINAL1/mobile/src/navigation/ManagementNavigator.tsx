import React from 'react';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import ManagementMenuScreen from '../screens/management/ManagementMenuScreen';
import UserManagementScreen from '../screens/management/UserManagementScreen';
import TenantManagementScreen from '../screens/management/TenantManagementScreen';
import IncidentReportsScreen from '../screens/management/IncidentReportsScreen';
import AuditLogScreen from '../screens/management/AuditLogScreen';
import CoordinationScreen from '../screens/management/CoordinationScreen';
import FleetHealthScreen from '../screens/management/FleetHealthScreen';
import SystemHealthScreen from '../screens/management/SystemHealthScreen';
import ManagedDeploymentScreen from '../screens/management/ManagedDeploymentScreen';
import ScheduledBookingsScreen from '../screens/management/ScheduledBookingsScreen';

const Stack = createNativeStackNavigator();

const ManagementNavigator: React.FC = () => (
  <Stack.Navigator screenOptions={{ headerTitleAlign: 'center' }}>
    <Stack.Screen name="ManagementMenu" component={ManagementMenuScreen} options={{ title: 'Manage' }} />
    <Stack.Screen name="UserManagement" component={UserManagementScreen} options={{ title: 'User Management' }} />
    <Stack.Screen name="TenantManagement" component={TenantManagementScreen} options={{ title: 'Tenant Management' }} />
    <Stack.Screen name="IncidentReports" component={IncidentReportsScreen} options={{ title: 'Incident Reports' }} />
    <Stack.Screen name="AuditLog" component={AuditLogScreen} options={{ title: 'Audit Log' }} />
    <Stack.Screen name="Coordination" component={CoordinationScreen} options={{ title: 'Coordination Panel' }} />
    <Stack.Screen name="ManagedDeployment" component={ManagedDeploymentScreen} options={{ title: 'Deploy Driver' }} />
    <Stack.Screen name="ScheduledBookings" component={ScheduledBookingsScreen} options={{ title: 'Scheduled Bookings' }} />
    <Stack.Screen name="FleetHealth" component={FleetHealthScreen} options={{ title: 'Fleet Health' }} />
    <Stack.Screen name="SystemHealth" component={SystemHealthScreen} options={{ title: 'System Health' }} />
  </Stack.Navigator>
);

export default ManagementNavigator;
