import React from 'react';
import {View, Text, TouchableOpacity, StyleSheet, Alert, ScrollView, Share} from 'react-native';
import {useDispatch, useSelector} from 'react-redux';
import {useNavigation} from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import {RootState, AppDispatch} from '../../redux/store';
import {logoutThunk} from '../../redux/slices/authSlice';
import apiClient from '../../services/api';
import {COLORS, FONTS, SIZES} from '../../utils/constants';
import {formatPhoneNumber} from '../../utils/formatters';

interface MenuItem {
  icon: string;
  label: string;
  route?: string;
  onPress?: () => void;
  danger?: boolean;
}

const ProfileScreen: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigation = useNavigation();
  const user = useSelector((state: RootState) => state.auth.user);

  const handleLogout = () => {
    Alert.alert('Logout', 'Are you sure you want to logout?', [
      {text: 'Cancel', style: 'cancel'},
      {
        text: 'Logout',
        style: 'destructive',
        onPress: async () => {
          await dispatch(logoutThunk());
        },
      },
    ]);
  };

  // UC-C13: export all personal data (Uganda DPA 2019). Fetches the data bundle and
  // hands it to the OS share sheet so the user can save/send it.
  const handleExportData = async () => {
    try {
      const res = await apiClient.get('/users/me/data-export');
      const json = JSON.stringify(res.data?.data ?? res.data, null, 2);
      await Share.share({title: 'My AMBULINK Data', message: json});
    } catch (err: any) {
      Alert.alert('Export failed', err?.response?.data?.error?.message || err?.message || 'Could not export your data');
    }
  };

  // UC-C14: permanently delete the account (Uganda DPA 2019 right to erasure).
  const handleDeleteAccount = () => {
    Alert.alert(
      'Delete Account',
      'This permanently deletes your account and personal data. This cannot be undone. Continue?',
      [
        {text: 'Cancel', style: 'cancel'},
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              await apiClient.delete('/users/me');
              await dispatch(logoutThunk());
            } catch (err: any) {
              Alert.alert(
                'Delete failed',
                err?.response?.data?.error?.message || err?.message || 'Could not delete your account',
              );
            }
          },
        },
      ],
    );
  };

  if (!user) {
    return null;
  }

  const menuItems: MenuItem[] = [
    {
      icon: 'account-edit',
      label: 'Edit Profile',
      route: 'EditProfile',
    },
    {
      icon: 'lock-reset',
      label: 'Change Password',
      route: 'ChangePassword',
    },
    {
      icon: 'download',
      label: 'Export My Data',
      onPress: handleExportData,
    },
    {
      icon: 'help-circle-outline',
      label: 'Help & Support',
      route: 'HelpSupport',
    },
    {
      icon: 'server-network',
      label: 'Server Settings',
      route: 'ServerSettings',
    },
    {
      icon: 'information-outline',
      label: 'About AMBULINK',
      onPress: () =>
        Alert.alert(
          'About AMBULINK',
          'AMBULINK v2.1.0\n\nEmergency Ambulance Dispatch System\nMade in Uganda 🇺🇬\n\nContact: support@ambulink.ug',
        ),
    },
    {
      icon: 'logout',
      label: 'Logout',
      onPress: handleLogout,
      danger: true,
    },
    {
      icon: 'account-remove',
      label: 'Delete My Account',
      onPress: handleDeleteAccount,
      danger: true,
    },
  ];

  return (
    <ScrollView style={styles.container} showsVerticalScrollIndicator={false}>
      {/* Avatar / user card */}
      <View style={styles.header}>
        <View style={styles.avatar}>
          <Icon name="account" size={60} color={COLORS.primary} />
        </View>
        <Text style={styles.name}>{user.fullName}</Text>
        <Text style={styles.phone}>{formatPhoneNumber(user.phone)}</Text>
        <View style={styles.roleBadge}>
          <Text style={styles.roleText}>
            {user.role.replace(/_/g, ' ').toUpperCase()}
          </Text>
        </View>
      </View>

      {/* Menu */}
      <View style={styles.menuCard}>
        {menuItems.map((item, index) => (
          <TouchableOpacity
            key={item.label}
            style={[
              styles.menuItem,
              index < menuItems.length - 1 && styles.menuItemBorder,
              item.danger && styles.menuItemDanger,
            ]}
            onPress={
              item.onPress
                ? item.onPress
                : () => (navigation as any).navigate(item.route)
            }
            activeOpacity={0.7}>
            <Icon
              name={item.icon}
              size={22}
              color={item.danger ? COLORS.danger : COLORS.text}
              style={styles.menuIcon}
            />
            <Text
              style={[
                styles.menuLabel,
                item.danger && styles.menuLabelDanger,
              ]}>
              {item.label}
            </Text>
            {!item.danger && (
              <Icon name="chevron-right" size={20} color={COLORS.textSecondary} />
            )}
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  header: {
    backgroundColor: '#fff',
    paddingVertical: SIZES.padding * 3,
    paddingHorizontal: SIZES.padding * 2,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  avatar: {
    width: 100,
    height: 100,
    borderRadius: 50,
    backgroundColor: `${COLORS.primary}18`,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: SIZES.padding,
  },
  name: {
    fontSize: 22,
    fontFamily: FONTS.bold,
    color: COLORS.text,
    marginBottom: 4,
  },
  phone: {
    fontSize: 15,
    fontFamily: FONTS.regular,
    color: COLORS.textSecondary,
    marginBottom: SIZES.padding * 0.75,
  },
  roleBadge: {
    backgroundColor: `${COLORS.primary}18`,
    paddingHorizontal: SIZES.padding,
    paddingVertical: 4,
    borderRadius: 12,
  },
  roleText: {
    fontSize: 11,
    fontFamily: FONTS.bold,
    color: COLORS.primary,
    letterSpacing: 0.5,
  },
  menuCard: {
    backgroundColor: '#fff',
    marginTop: SIZES.padding * 1.5,
    marginHorizontal: SIZES.padding,
    borderRadius: SIZES.borderRadius,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: {width: 0, height: 1},
    shadowOpacity: 0.06,
    shadowRadius: 2,
    overflow: 'hidden',
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZES.padding * 1.25,
    paddingVertical: SIZES.padding * 1.1,
  },
  menuItemBorder: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  menuItemDanger: {
    marginTop: 4,
  },
  menuIcon: {
    marginRight: SIZES.padding,
  },
  menuLabel: {
    flex: 1,
    fontSize: 15,
    fontFamily: FONTS.regular,
    color: COLORS.text,
  },
  menuLabelDanger: {
    color: COLORS.danger,
    fontFamily: FONTS.medium,
  },
});

export default ProfileScreen;
