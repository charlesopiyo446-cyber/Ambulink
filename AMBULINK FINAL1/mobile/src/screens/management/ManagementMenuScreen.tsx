import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import Icon from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSelector } from 'react-redux';
import { RootState } from '../../redux/store';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface MenuItem {
  key: string;
  label: string;
  description: string;
  icon: string;
  screen: string;
  roles: string[];
}

// Web feature parity (management/* pages) brought to mobile, role-scoped to match
// the web RoleGuard rules and the §6 access-control matrix.
const ITEMS: MenuItem[] = [
  { key: 'users', label: 'User Management', description: 'Create staff, reset passwords, view users', icon: 'account-group', screen: 'UserManagement', roles: ['hospital_admin', 'hospital_sysadmin', 'super_admin'] },
  { key: 'tenants', label: 'Tenant Management', description: 'Onboard & manage hospitals/providers', icon: 'office-building', screen: 'TenantManagement', roles: ['super_admin'] },
  { key: 'incidents', label: 'Incident Reports', description: 'Review & resolve driver incidents', icon: 'alert-octagon', screen: 'IncidentReports', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin'] },
  { key: 'coordination', label: 'Coordination Panel', description: 'Requests still needing ambulances; force-dispatch', icon: 'sitemap', screen: 'Coordination', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin'] },
  { key: 'deploy', label: 'Deploy Driver', description: 'Assign a driver onto an available ambulance', icon: 'account-arrow-right', screen: 'ManagedDeployment', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin'] },
  { key: 'scheduled', label: 'Scheduled Bookings', description: 'Review & accept/decline non-emergency bookings', icon: 'calendar-clock', screen: 'ScheduledBookings', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin'] },
  { key: 'fleetHealth', label: 'Fleet Health', description: 'Low fuel, insurance, maintenance, offline', icon: 'heart-pulse', screen: 'FleetHealth', roles: ['hospital_admin', 'hospital_sysadmin', 'fleet_manager', 'super_admin'] },
  { key: 'audit', label: 'Audit Log', description: 'Full trail of sensitive actions', icon: 'shield-search', screen: 'AuditLog', roles: ['hospital_sysadmin', 'super_admin'] },
  { key: 'sysHealth', label: 'System Health', description: 'Services status (DB, Redis, Maps, FCM)', icon: 'server', screen: 'SystemHealth', roles: ['super_admin'] },
];

const ManagementMenuScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const role = useSelector((s: RootState) => s.auth.user?.role) || '';
  const items = ITEMS.filter(i => i.roles.includes(role));

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      {items.map(item => (
        <TouchableOpacity
          key={item.key}
          style={styles.card}
          activeOpacity={0.85}
          onPress={() => navigation.navigate(item.screen)}
        >
          <View style={styles.iconWrap}>
            <Icon name={item.icon} size={26} color={COLORS.primary} />
          </View>
          <View style={styles.cardText}>
            <Text style={styles.cardTitle}>{item.label}</Text>
            <Text style={styles.cardDesc}>{item.description}</Text>
          </View>
          <Icon name="chevron-right" size={24} color={COLORS.textSecondary} />
        </TouchableOpacity>
      ))}
      {items.length === 0 && (
        <Text style={styles.empty}>No management tools available for your role.</Text>
      )}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SIZES.padding },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: SIZES.borderRadius,
    padding: SIZES.padding,
    marginBottom: SIZES.padding * 0.75,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  iconWrap: {
    width: 46, height: 46, borderRadius: 23,
    backgroundColor: '#FEE2E2',
    justifyContent: 'center', alignItems: 'center',
    marginRight: SIZES.padding,
  },
  cardText: { flex: 1 },
  cardTitle: { fontSize: 16, fontFamily: FONTS.bold, color: COLORS.text },
  cardDesc: { fontSize: 12, fontFamily: FONTS.regular, color: COLORS.textSecondary, marginTop: 2 },
  empty: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
});

export default ManagementMenuScreen;
