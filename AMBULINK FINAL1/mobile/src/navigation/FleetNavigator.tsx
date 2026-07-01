import React from 'react';
import {createBottomTabNavigator} from '@react-navigation/bottom-tabs';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {COLORS} from '../utils/constants';
import LogoutButton from '../components/LogoutButton';

import FleetMapScreen from '../screens/fleet/FleetMapScreen';
import VehicleListScreen from '../screens/fleet/VehicleListScreen';
import VehicleDetailsScreen from '../screens/fleet/VehicleDetailsScreen';
import DriverListScreen from '../screens/fleet/DriverListScreen';
import DriverDetailScreen from '../screens/fleet/DriverDetailScreen';
import FleetReportsScreen from '../screens/fleet/FleetReportsScreen';
import ManagementNavigator from './ManagementNavigator';
import ProfileNavigator from './ProfileNavigator';

const Tab = createBottomTabNavigator();
const VehicleStack = createNativeStackNavigator();
const DriverStack = createNativeStackNavigator();
const TAB_ICON_SIZE = 24;

const VehiclesNavigator: React.FC = () => (
  <VehicleStack.Navigator>
    <VehicleStack.Screen
      name="VehicleList"
      component={VehicleListScreen}
      options={{title: 'Vehicles', headerTitleAlign: 'center'}}
    />
    <VehicleStack.Screen
      name="VehicleDetails"
      component={VehicleDetailsScreen}
      options={{title: 'Vehicle Details', headerTitleAlign: 'center'}}
    />
  </VehicleStack.Navigator>
);

const DriversNavigator: React.FC = () => (
  <DriverStack.Navigator>
    <DriverStack.Screen
      name="DriverList"
      component={DriverListScreen}
      options={{title: 'Drivers', headerTitleAlign: 'center'}}
    />
    <DriverStack.Screen
      name="DriverDetail"
      component={DriverDetailScreen}
      options={{title: 'Driver Details', headerTitleAlign: 'center'}}
    />
  </DriverStack.Navigator>
);

const FleetNavigator: React.FC = () => (
  <Tab.Navigator
    screenOptions={({route}) => ({
      tabBarIcon: ({color}) => {
        const icons: Record<string, string> = {
          Map: 'map-marker-multiple',
          Vehicles: 'ambulance',
          Drivers: 'account-group',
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
      name="Map"
      component={FleetMapScreen}
      options={{
        title: 'Fleet Map',
        tabBarLabel: 'Map',
        headerRight: () => <LogoutButton />,
      }}
    />
    <Tab.Screen
      name="Vehicles"
      component={VehiclesNavigator}
      options={{title: 'Vehicles', tabBarLabel: 'Vehicles', headerShown: false}}
    />
    <Tab.Screen
      name="Drivers"
      component={DriversNavigator}
      options={{title: 'Drivers', tabBarLabel: 'Drivers', headerShown: false}}
    />
    <Tab.Screen
      name="Reports"
      component={FleetReportsScreen}
      options={{title: 'Fleet Reports', tabBarLabel: 'Reports'}}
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

export default FleetNavigator;
