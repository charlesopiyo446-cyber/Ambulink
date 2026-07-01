import React from 'react';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS} from '../utils/constants';
import LogoutButton from '../components/LogoutButton';

import AdminDashboardScreen from '../screens/admin/AdminDashboardScreen';
import RequestQueueScreen from '../screens/admin/RequestQueueScreen';
import FleetMapScreen from '../screens/admin/FleetMapScreen';
import ReportsScreen from '../screens/admin/ReportsScreen';
import RequestAlertScreen from '../screens/admin/RequestAlertScreen';
import AssignDriverScreen from '../screens/admin/AssignDriverScreen';
import ManagementNavigator from './ManagementNavigator';
import ProfileNavigator from './ProfileNavigator';

const Tab = createBottomTabNavigator();
const RequestsStack = createNativeStackNavigator();
const TAB_ICON_SIZE = 24;

const RequestsNavigator: React.FC = () => (
  <RequestsStack.Navigator>
    <RequestsStack.Screen
      name="RequestQueue"
      component={RequestQueueScreen}
      options={{title: 'Request Queue', headerTitleAlign: 'center'}}
    />
    <RequestsStack.Screen
      name="RequestAlert"
      component={RequestAlertScreen}
      options={{title: 'New Request', presentation: 'modal', headerTitleAlign: 'center'}}
    />
    <RequestsStack.Screen
      name="AssignDriver"
      component={AssignDriverScreen}
      options={{title: 'Assign Driver', headerTitleAlign: 'center'}}
    />
  </RequestsStack.Navigator>
);

const AdminNavigator: React.FC = () => (
  <Tab.Navigator
    screenOptions={({route}) => ({
      tabBarIcon: ({color}) => {
        const icons: Record<string, string> = {
          Dashboard: 'view-dashboard',
          Requests: 'clipboard-list',
          FleetMap: 'map-marker-multiple',
          Reports: 'chart-bar',
          Manage: 'cog',
          Profile: 'account-circle',
        };
        return (
          <Icon name={icons[route.name] || 'circle'} size={TAB_ICON_SIZE} color={color} />
        );
      },
      tabBarActiveTintColor: COLORS.primary,
      tabBarInactiveTintColor: COLORS.textSecondary,
      tabBarStyle: {height: 64, paddingBottom: 10, paddingTop: 6},
      tabBarLabelStyle: {fontSize: 11, fontWeight: '600'},
      headerTitleAlign: 'center',
    })}>
    <Tab.Screen
      name="Dashboard"
      component={AdminDashboardScreen}
      options={{
        title: 'Dashboard',
        tabBarLabel: 'Dashboard',
        headerRight: () => <LogoutButton />,
      }}
    />
    <Tab.Screen
      name="Requests"
      component={RequestsNavigator}
      options={{title: 'Requests', tabBarLabel: 'Requests', headerShown: false}}
    />
    <Tab.Screen
      name="FleetMap"
      component={FleetMapScreen}
      options={{title: 'Fleet Map', tabBarLabel: 'Fleet'}}
    />
    <Tab.Screen
      name="Reports"
      component={ReportsScreen}
      options={{title: 'Reports', tabBarLabel: 'Reports'}}
    />
    <Tab.Screen
      name="Manage"
      component={ManagementNavigator}
      options={{title: 'Manage', tabBarLabel: 'Manage', headerShown: false}}
    />
    <Tab.Screen
      name="Profile"
      component={ProfileNavigator}
      options={{title: 'Profile', tabBarLabel: 'Profile', headerShown: false}}
    />
  </Tab.Navigator>
);

export default AdminNavigator;
