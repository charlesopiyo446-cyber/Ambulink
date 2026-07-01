import React, { useState, useEffect, useCallback } from 'react';
import {
  View, Text, StyleSheet, FlatList, TouchableOpacity, Modal,
  TextInput, Alert, ActivityIndicator, ScrollView,
} from 'react-native';
import { useSelector } from 'react-redux';
import { RootState } from '../../redux/store';
import apiClient from '../../services/api';
import { COLORS, FONTS, SIZES } from '../../utils/constants';

interface User {
  id: number; full_name: string; phone: string; role: string;
  is_active: number; is_verified: number; tenant_id?: number;
}

const ROLE_LABELS: Record<string, string> = {
  client: 'Client', driver: 'Driver', hospital_admin: 'Hospital Admin',
  hospital_sysadmin: 'Sysadmin', fleet_manager: 'Fleet Manager',
  dispatcher: 'Dispatcher', report_analyst: 'Report Analyst', super_admin: 'Super Admin',
};

// What each role may create — mirrors the backend `allowedCreations` in createStaff
// so the UI only offers roles the actor is actually permitted to create.
const CREATABLE_BY_ROLE: Record<string, string[]> = {
  super_admin:       ['driver', 'fleet_manager', 'hospital_admin', 'hospital_sysadmin', 'dispatcher', 'report_analyst'],
  hospital_admin:    ['driver', 'fleet_manager', 'hospital_sysadmin', 'dispatcher', 'report_analyst'],
  hospital_sysadmin: ['driver', 'fleet_manager', 'dispatcher', 'report_analyst'],
};

const UserManagementScreen: React.FC = () => {
  const myRole = useSelector((s: RootState) => s.auth.user?.role) || '';
  const creatableRoles = CREATABLE_BY_ROLE[myRole] || ['driver', 'fleet_manager'];
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [showCreate, setShowCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [filter, setFilter] = useState('all');

  // create form
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('driver');
  // super_admin assigns the new account to a specific tenant (tenant admins
  // implicitly create within their own tenant, so no selector is shown to them).
  const [tenantId, setTenantId] = useState('');
  const [tenants, setTenants] = useState<{ id: number; name: string }[]>([]);

  // reset-password modal (Android-safe; Alert.prompt is iOS-only)
  const [resetTarget, setResetTarget] = useState<User | null>(null);
  const [resetPw, setResetPw] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/users', { params: { limit: 100 } });
      setUsers(res.data?.data?.users || []);
    } catch { Alert.alert('Error', 'Failed to load users'); }
    finally { setLoading(false); }
  }, []);

  useEffect(() => { load(); }, [load]);

  // Super admin needs the tenant list to assign new staff/admins to a tenant.
  useEffect(() => {
    if (myRole !== 'super_admin') return;
    apiClient.get('/tenants', { params: { limit: 200 } })
      .then(res => setTenants(res.data?.data?.tenants || []))
      .catch(() => {});
  }, [myRole]);

  const createStaff = async () => {
    if (!fullName.trim() || fullName.trim().length < 3) return Alert.alert('Validation', 'Full name must be at least 3 characters');
    if (!phone.trim()) return Alert.alert('Validation', 'Phone is required');
    if (password.length < 8) return Alert.alert('Validation', 'Password must be at least 8 characters');
    // Super admin must tie tenant-scoped accounts to a tenant (e.g. a new tenant's sysadmin).
    if (myRole === 'super_admin' && !tenantId) return Alert.alert('Validation', 'Select the tenant this account belongs to');
    setSaving(true);
    try {
      await apiClient.post('/users/staff', {
        fullName: fullName.trim(), phone: phone.trim(), password, role,
        ...(myRole === 'super_admin' && tenantId ? { tenantId: parseInt(tenantId, 10) } : {}),
      });
      setShowCreate(false); setFullName(''); setPhone(''); setPassword(''); setRole(creatableRoles[0] || 'driver'); setTenantId('');
      Alert.alert('Success', 'Staff account created');
      load();
    } catch (e: any) {
      Alert.alert('Error', e.response?.data?.error?.message || 'Failed to create staff');
    } finally { setSaving(false); }
  };

  const submitReset = async () => {
    if (!resetTarget) return;
    if (resetPw.length < 8) return Alert.alert('Validation', 'Password must be at least 8 characters');
    try {
      await apiClient.patch(`/users/${resetTarget.id}/reset-password`, { newPassword: resetPw });
      setResetTarget(null); setResetPw('');
      Alert.alert('Success', 'Password reset');
    } catch (e: any) { Alert.alert('Error', e.response?.data?.error?.message || 'Failed'); }
  };

  const toggleActive = async (u: User) => {
    try { await apiClient.patch(`/users/${u.id}`, { is_active: u.is_active ? 0 : 1 }); load(); }
    catch (e: any) { Alert.alert('Error', e.response?.data?.error?.message || 'Failed to update'); }
  };

  const filtered = users.filter(u => filter === 'all' ? true : u.role === filter);

  if (loading) return <View style={styles.center}><ActivityIndicator size="large" color={COLORS.primary} /></View>;

  return (
    <View style={styles.container}>
      <View style={styles.filterRow}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          {['all', 'driver', 'fleet_manager', 'hospital_admin', 'client'].map(f => (
            <TouchableOpacity key={f} style={[styles.chip, filter === f && styles.chipActive]} onPress={() => setFilter(f)}>
              <Text style={[styles.chipText, filter === f && styles.chipTextActive]}>{f === 'all' ? 'All' : ROLE_LABELS[f] || f}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={u => String(u.id)}
        contentContainerStyle={{ padding: SIZES.padding }}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <View style={{ flex: 1 }}>
              <Text style={styles.name}>{item.full_name}</Text>
              <Text style={styles.meta}>{item.phone}</Text>
              <View style={styles.badgeRow}>
                <View style={styles.roleBadge}><Text style={styles.roleBadgeText}>{ROLE_LABELS[item.role] || item.role}</Text></View>
                <View style={[styles.statusDot, { backgroundColor: item.is_active ? COLORS.success : COLORS.offline }]} />
                <Text style={styles.statusText}>{item.is_active ? 'Active' : 'Inactive'}</Text>
                {!item.is_verified && <Text style={styles.unverified}>• Unverified</Text>}
              </View>
            </View>
            <View style={styles.actions}>
              <TouchableOpacity style={styles.actionBtn} onPress={() => { setResetTarget(item); setResetPw(''); }}>
                <Text style={styles.actionText}>Reset PW</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.actionBtn, item.is_active ? styles.deactivate : styles.activate]} onPress={() => toggleActive(item)}>
                <Text style={[styles.actionText, { color: item.is_active ? COLORS.danger : COLORS.success }]}>{item.is_active ? 'Disable' : 'Enable'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}
        ListEmptyComponent={<Text style={styles.empty}>No users found.</Text>}
      />

      <TouchableOpacity style={styles.fab} onPress={() => setShowCreate(true)} activeOpacity={0.85}>
        <Text style={styles.fabText}>+ Create Staff</Text>
      </TouchableOpacity>

      <Modal visible={showCreate} animationType="slide" transparent onRequestClose={() => setShowCreate(false)}>
        <View style={styles.modalOverlay}>
          <View style={styles.modal}>
            <Text style={styles.modalTitle}>Create Staff Account</Text>
            <TextInput style={styles.input} placeholder="Full name" value={fullName} onChangeText={setFullName} placeholderTextColor={COLORS.textSecondary} />
            <TextInput style={styles.input} placeholder="Phone (+2567...)" value={phone} onChangeText={setPhone} keyboardType="phone-pad" placeholderTextColor={COLORS.textSecondary} />
            <TextInput style={styles.input} placeholder="Temporary password (min 8)" value={password} onChangeText={setPassword} secureTextEntry placeholderTextColor={COLORS.textSecondary} />
            <Text style={styles.label}>Role</Text>
            <View style={styles.roleRow}>
              {creatableRoles.map(r => (
                <TouchableOpacity key={r} style={[styles.roleChip, role === r && styles.roleChipActive]} onPress={() => setRole(r)}>
                  <Text style={[styles.roleChipText, role === r && styles.roleChipTextActive]}>{ROLE_LABELS[r]}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Tenant selector — only the super admin assigns accounts across tenants
                (e.g. creating a brand-new tenant's hospital_sysadmin/hospital_admin). */}
            {myRole === 'super_admin' && (
              <>
                <Text style={styles.label}>Tenant</Text>
                <View style={styles.roleRow}>
                  {tenants.length === 0 ? (
                    <Text style={styles.meta}>No tenants — create one in Tenant Management first.</Text>
                  ) : tenants.map(t => (
                    <TouchableOpacity key={t.id} style={[styles.roleChip, tenantId === String(t.id) && styles.roleChipActive]} onPress={() => setTenantId(String(t.id))}>
                      <Text style={[styles.roleChipText, tenantId === String(t.id) && styles.roleChipTextActive]}>{t.name}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </>
            )}
            <View style={styles.modalBtns}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setShowCreate(false)} disabled={saving}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={createStaff} disabled={saving}>
                <Text style={styles.saveText}>{saving ? 'Saving...' : 'Create'}</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal visible={!!resetTarget} animationType="fade" transparent onRequestClose={() => setResetTarget(null)}>
        <View style={styles.modalOverlay}>
          <View style={[styles.modal, { borderRadius: 16, margin: SIZES.padding }]}>
            <Text style={styles.modalTitle}>Reset Password</Text>
            <Text style={styles.meta}>{resetTarget?.full_name}</Text>
            <TextInput style={[styles.input, { marginTop: 10 }]} placeholder="New password (min 8)" value={resetPw} onChangeText={setResetPw} secureTextEntry placeholderTextColor={COLORS.textSecondary} />
            <View style={styles.modalBtns}>
              <TouchableOpacity style={[styles.modalBtn, styles.cancelBtn]} onPress={() => setResetTarget(null)}>
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalBtn, styles.saveBtn]} onPress={submitReset}>
                <Text style={styles.saveText}>Reset</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  filterRow: { backgroundColor: COLORS.white, paddingVertical: 8, paddingHorizontal: SIZES.padding, borderBottomWidth: 1, borderBottomColor: COLORS.border },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: '#F3F4F6', marginRight: 8 },
  chipActive: { backgroundColor: COLORS.primary },
  chipText: { fontSize: 12, color: COLORS.textSecondary, fontFamily: FONTS.medium },
  chipTextActive: { color: '#fff' },
  card: { flexDirection: 'row', backgroundColor: COLORS.white, borderRadius: SIZES.borderRadius, padding: SIZES.padding, marginBottom: 10, elevation: 1, alignItems: 'center' },
  name: { fontSize: 15, fontFamily: FONTS.bold, color: COLORS.text },
  meta: { fontSize: 12, color: COLORS.textSecondary, marginTop: 2 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 6 },
  roleBadge: { backgroundColor: '#EFF6FF', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10 },
  roleBadgeText: { fontSize: 10, color: '#1D4ED8', fontFamily: FONTS.medium },
  statusDot: { width: 8, height: 8, borderRadius: 4 },
  statusText: { fontSize: 11, color: COLORS.textSecondary },
  unverified: { fontSize: 11, color: COLORS.warning },
  actions: { gap: 6 },
  actionBtn: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 6, backgroundColor: '#F3F4F6', alignItems: 'center' },
  activate: { backgroundColor: '#ECFDF5' },
  deactivate: { backgroundColor: '#FEF2F2' },
  actionText: { fontSize: 12, fontFamily: FONTS.medium, color: COLORS.text },
  empty: { textAlign: 'center', color: COLORS.textSecondary, marginTop: SIZES.padding * 3 },
  fab: { position: 'absolute', bottom: SIZES.padding, alignSelf: 'center', backgroundColor: COLORS.primary, paddingHorizontal: 24, paddingVertical: 14, borderRadius: 28, elevation: 4 },
  fabText: { color: '#fff', fontFamily: FONTS.bold, fontSize: 15 },
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.4)', justifyContent: 'flex-end' },
  modal: { backgroundColor: COLORS.white, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: SIZES.padding * 1.5 },
  modalTitle: { fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text, marginBottom: SIZES.padding },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, padding: 12, marginBottom: 10, color: COLORS.text },
  label: { fontSize: 12, color: COLORS.textSecondary, marginBottom: 6, fontFamily: FONTS.medium },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: SIZES.padding },
  roleChip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, backgroundColor: '#F3F4F6' },
  roleChipActive: { backgroundColor: COLORS.primary },
  roleChipText: { fontSize: 12, color: COLORS.textSecondary, fontFamily: FONTS.medium },
  roleChipTextActive: { color: '#fff' },
  modalBtns: { flexDirection: 'row', gap: 12 },
  modalBtn: { flex: 1, padding: 14, borderRadius: 8, alignItems: 'center' },
  cancelBtn: { backgroundColor: '#F3F4F6' },
  saveBtn: { backgroundColor: COLORS.primary },
  cancelText: { color: COLORS.text, fontFamily: FONTS.medium },
  saveText: { color: '#fff', fontFamily: FONTS.bold },
});

export default UserManagementScreen;
