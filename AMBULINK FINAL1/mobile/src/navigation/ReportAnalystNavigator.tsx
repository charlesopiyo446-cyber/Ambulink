import React from 'react';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS} from '../utils/constants';
import LogoutButton from '../components/LogoutButton';

import ReportsHubScreen from '../screens/management/ReportsHubScreen';
import AuditLogScreen from '../screens/management/AuditLogScreen';
import ProfileNavigator from './ProfileNavigator';

const Tab = createBottomTabNavigator();
const TAB_ICON_SIZE = 24;

/**
 * report_analyst — read-only reporting & audit access (mobile parity with the
 * web report_analyst routes: /reports + /management/audit-log).
 */
const ReportAnalystNavigator: React.FC = () => (
  <Tab.Navigator
    screenOptions={({route}) => ({
      tabBarIcon: ({color}) => {
        const icons: Record<string, string> = {
          Reports: 'chart-bar',
          Audit: 'file-document-outline',
          Profile: 'account-circle',
        };
        return <Icon name={icons[route.name] || 'circle'} size={TAB_ICON_SIZE} color={color} />;
      },
      tabBarActiveTintColor: COLORS.primary,
      tabBarInactiveTintColor: COLORS.textSecondary,
      tabBarStyle: {height: 64, paddingBottom: 10, paddingTop: 6},
      tabBarLabelStyle: {fontSize: 11, fontWeight: '600'},
      headerTitleAlign: 'center',
    })}>
    <Tab.Screen
      name="Reports"
      component={ReportsHubScreen}
      options={{title: 'Reports', tabBarLabel: 'Reports', headerRight: () => <LogoutButton />}}
    />
    <Tab.Screen
      name="Audit"
      component={AuditLogScreen}
      options={{title: 'Audit Log', tabBarLabel: 'Audit'}}
    />
    <Tab.Screen
      name="Profile"
      component={ProfileNavigator}
      options={{title: 'Profile', tabBarLabel: 'Profile', headerShown: false}}
    />
  </Tab.Navigator>
);

export default ReportAnalystNavigator;
