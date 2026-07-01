import React from 'react';
import {createNativeStackNavigator} from '@react-navigation/native-stack';
import ProfileScreen from '../screens/common/ProfileScreen';
import EditProfileScreen from '../screens/common/EditProfileScreen';
import ChangePasswordScreen from '../screens/common/ChangePasswordScreen';
import HelpSupportScreen from '../screens/common/HelpSupportScreen';
import ServerSettingsScreen from '../screens/common/ServerSettingsScreen';

export type ProfileStackParamList = {
  ProfileMain: undefined;
  EditProfile: undefined;
  ChangePassword: undefined;
  HelpSupport: undefined;
  ServerSettings: undefined;
};

const Stack = createNativeStackNavigator<ProfileStackParamList>();

const ProfileNavigator: React.FC = () => (
  <Stack.Navigator screenOptions={{headerTitleAlign: 'center'}}>
    <Stack.Screen
      name="ProfileMain"
      component={ProfileScreen}
      options={{title: 'Profile'}}
    />
    <Stack.Screen
      name="EditProfile"
      component={EditProfileScreen}
      options={{title: 'Edit Profile'}}
    />
    <Stack.Screen
      name="ChangePassword"
      component={ChangePasswordScreen}
      options={{title: 'Change Password'}}
    />
    <Stack.Screen
      name="HelpSupport"
      component={HelpSupportScreen}
      options={{title: 'Help & Support'}}
    />
    <Stack.Screen
      name="ServerSettings"
      component={ServerSettingsScreen}
      options={{title: 'Server Settings'}}
    />
  </Stack.Navigator>
);

export default ProfileNavigator;
