import React from 'react';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS} from '../utils/constants';
import LogoutButton from '../components/LogoutButton';

import HomeScreen from '../screens/client/HomeScreen';
import BookingScreen from '../screens/client/BookingScreen';
import RequestTrackingScreen from '../screens/client/RequestTrackingScreen';
import RequestHistoryScreen from '../screens/client/RequestHistoryScreen';
import RequestDetailsScreen from '../screens/client/RequestDetailsScreen';
import FeedbackScreen from '../screens/client/FeedbackScreen';
import NotificationsScreen from '../screens/client/NotificationsScreen';
import ProfileNavigator from './ProfileNavigator';

const Tab = createBottomTabNavigator();
const HomeStack = createNativeStackNavigator();
const HistoryStack = createNativeStackNavigator();
const TAB_ICON_SIZE = 24;

const HomeNavigator: React.FC = () => (
  <HomeStack.Navigator>
    <HomeStack.Screen
      name="ClientHome"
      component={HomeScreen}
      options={{
        title: 'AMBULINK',
        headerTitleAlign: 'center',
        headerRight: () => <LogoutButton />,
      }}
    />
    <HomeStack.Screen
      name="Booking"
      component={BookingScreen}
      options={{title: 'Book Ambulance', headerTitleAlign: 'center'}}
    />
    <HomeStack.Screen
      name="RequestTracking"
      component={RequestTrackingScreen}
      options={{title: 'Track Request', headerTitleAlign: 'center'}}
    />
    <HomeStack.Screen
      name="Feedback"
      component={FeedbackScreen}
      options={{title: 'Rate Your Trip', headerTitleAlign: 'center'}}
    />
  </HomeStack.Navigator>
);

const HistoryNavigator: React.FC = () => (
  <HistoryStack.Navigator>
    <HistoryStack.Screen
      name="RequestHistory"
      component={RequestHistoryScreen}
      options={{title: 'My Requests', headerTitleAlign: 'center'}}
    />
    <HistoryStack.Screen
      name="RequestDetails"
      component={RequestDetailsScreen}
      options={{title: 'Request Details', headerTitleAlign: 'center'}}
    />
    <HistoryStack.Screen
      name="Feedback"
      component={FeedbackScreen}
      options={{title: 'Rate Your Trip', headerTitleAlign: 'center'}}
    />
  </HistoryStack.Navigator>
);

const ClientNavigator: React.FC = () => (
  <Tab.Navigator
    screenOptions={({route}) => ({
      tabBarIcon: ({color}) => {
        const icons: Record<string, string> = {
          Home: 'home',
          History: 'history',
          Notifications: 'bell',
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
      name="History"
      component={HistoryNavigator}
      options={{tabBarLabel: 'History'}}
    />
    <Tab.Screen
      name="Notifications"
      component={NotificationsScreen}
      options={{
        headerShown: true,
        title: 'Notifications',
        headerTitleAlign: 'center',
        tabBarLabel: 'Alerts',
      }}
    />
    <Tab.Screen
      name="Profile"
      component={ProfileNavigator}
      options={{tabBarLabel: 'Profile', headerShown: false}}
    />
  </Tab.Navigator>
);

export default ClientNavigator;
