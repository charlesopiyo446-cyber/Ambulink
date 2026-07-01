import React from 'react';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS} from '../utils/constants';
import LogoutButton from '../components/LogoutButton';

import DriverHomeScreen from '../screens/driver/DriverHomeScreen';
import ActiveTripScreen from '../screens/driver/ActiveTripScreen';
import NavigationScreen from '../screens/driver/NavigationScreen';
import EarningsScreen from '../screens/driver/EarningsScreen';
import RequestAlertScreen from '../screens/driver/RequestAlertScreen';
import TripCompleteScreen from '../screens/driver/TripCompleteScreen';
import DeploymentScreen from '../screens/driver/DeploymentScreen';
import IncidentReportScreen from '../screens/driver/IncidentReportScreen';
import ProfileNavigator from './ProfileNavigator';

const Tab = createBottomTabNavigator();
const HomeStack = createNativeStackNavigator();
const TAB_ICON_SIZE = 24;

const HomeNavigator: React.FC = () => (
  <HomeStack.Navigator>
    <HomeStack.Screen
      name="DriverHome"
      component={DriverHomeScreen}
      options={{
        title: 'Driver Dashboard',
        headerTitleAlign: 'center',
        headerRight: () => <LogoutButton />,
      }}
    />
    <HomeStack.Screen
      name="RequestAlert"
      component={RequestAlertScreen}
      options={{title: 'New Request', presentation: 'modal', headerTitleAlign: 'center'}}
    />
    <HomeStack.Screen
      name="Navigation"
      component={NavigationScreen}
      options={{headerShown: false}}
    />
    <HomeStack.Screen
      name="TripComplete"
      component={TripCompleteScreen}
      options={{title: 'Complete Trip', headerTitleAlign: 'center'}}
    />
    <HomeStack.Screen
      name="IncidentReport"
      component={IncidentReportScreen}
      options={{title: 'Report Incident', headerTitleAlign: 'center'}}
    />
  </HomeStack.Navigator>
);

const DriverNavigator: React.FC = () => (
  <Tab.Navigator
    screenOptions={({route}) => ({
      tabBarIcon: ({color}) => {
        const icons: Record<string, string> = {
          Home: 'home',
          Deploy: 'satellite-uplink',
          ActiveTrip: 'ambulance',
          Earnings: 'cash-multiple',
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
      headerShown: false,
    })}>
    <Tab.Screen
      name="Home"
      component={HomeNavigator}
      options={{tabBarLabel: 'Home'}}
    />
    <Tab.Screen
      name="Deploy"
      component={DeploymentScreen}
      options={{
        headerShown: true,
        title: 'Deployment',
        headerTitleAlign: 'center',
        tabBarLabel: 'Deploy',
      }}
    />
    <Tab.Screen
      name="ActiveTrip"
      component={ActiveTripScreen}
      options={{
        headerShown: true,
        title: 'Active Trip',
        headerTitleAlign: 'center',
        tabBarLabel: 'Active Trip',
      }}
    />
    <Tab.Screen
      name="Earnings"
      component={EarningsScreen}
      options={{
        headerShown: true,
        title: 'Earnings',
        headerTitleAlign: 'center',
        tabBarLabel: 'Earnings',
      }}
    />
    <Tab.Screen
      name="Profile"
      component={ProfileNavigator}
      options={{tabBarLabel: 'Profile', headerShown: false}}
    />
  </Tab.Navigator>
);

export default DriverNavigator;
