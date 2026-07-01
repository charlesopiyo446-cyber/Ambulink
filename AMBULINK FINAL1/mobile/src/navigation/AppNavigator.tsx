import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { useSelector } from 'react-redux';
import { RootState } from '../redux/store';
import AuthNavigator from './AuthNavigator';
import RoleNavigator from './RoleNavigator';
import { navigationRef } from './navigationRef';

const linking = {
  prefixes: ['ambulink://'],
  config: {
    screens: {
      RequestTracking: 'request/:id',
      RequestDetails: 'request/:id/details',
    },
  },
};

const AppNavigator: React.FC = () => {
  const isAuthenticated = useSelector((state: RootState) => state.auth.isAuthenticated);

  return (
    <NavigationContainer ref={navigationRef} linking={linking}>
      {isAuthenticated ? <RoleNavigator /> : <AuthNavigator />}
    </NavigationContainer>
  );
};

export default AppNavigator;
