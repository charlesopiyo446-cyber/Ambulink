import React from 'react';
import { Alert, TouchableOpacity, StyleSheet } from 'react-native';
import { useDispatch } from 'react-redux';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { AppDispatch } from '../redux/store';
import { logoutThunk } from '../redux/slices/authSlice';
import { COLORS } from '../utils/constants';

const LogoutButton: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Logout',
        style: 'destructive',
        onPress: () => dispatch(logoutThunk()),
      },
    ]);
  };

  return (
    <TouchableOpacity onPress={handleLogout} style={styles.button} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
      <Icon name="logout" size={24} color={COLORS.danger} />
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    marginRight: 16,
  },
});

export default LogoutButton;
