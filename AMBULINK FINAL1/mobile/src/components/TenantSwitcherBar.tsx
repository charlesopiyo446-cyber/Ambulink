/**
 * Super-admin tenant context switcher (mobile).
 *
 * Shows the platform owner which tenant they are currently "acting as" and lets
 * them pick another (or exit to the global view). Selecting a tenant scopes every
 * API request (X-Act-As-Tenant header) and the live map to that tenant. Renders
 * nothing for non-super_admin users, so it can be dropped into any admin screen.
 */
import React, {useEffect, useState} from 'react';
import {
  View, Text, StyleSheet, TouchableOpacity, Modal, FlatList, TextInput,
} from 'react-native';
import {useSelector, useDispatch} from 'react-redux';
import {RootState} from '../redux/store';
import {setActingTenant, clearActingTenant} from '../redux/slices/authSlice';
import apiClient from '../services/api';
import {COLORS, FONTS, SIZES} from '../utils/constants';

interface TenantOption {
  id: number;
  name: string;
}

const TenantSwitcherBar: React.FC = () => {
  const dispatch = useDispatch();
  const user = useSelector((s: RootState) => s.auth.user);
  const actingTenantId = useSelector((s: RootState) => s.auth.actingTenantId);
  const actingTenantName = useSelector((s: RootState) => s.auth.actingTenantName);

  const [open, setOpen] = useState(false);
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [query, setQuery] = useState('');

  const isSuperAdmin = user?.role === 'super_admin';

  useEffect(() => {
    if (!isSuperAdmin || !open || tenants.length) return;
    apiClient
      .get('/tenants?limit=500')
      .then(res => {
        const list: TenantOption[] = (res.data?.data?.tenants ?? []).map((t: any) => ({
          id: t.id,
          name: t.name,
        }));
        setTenants(list);
      })
      .catch(() => {});
  }, [isSuperAdmin, open, tenants.length]);

  if (!isSuperAdmin) return null;

  const filtered = query
    ? tenants.filter(t => t.name.toLowerCase().includes(query.toLowerCase()))
    : tenants;

  return (
    <View style={[styles.bar, actingTenantId ? styles.barActive : styles.barIdle]}>
      <Text style={styles.barText} numberOfLines={1}>
        {actingTenantId ? `🏥 Tenant: ${actingTenantName}` : '🌐 No tenant selected'}
      </Text>
      <View style={styles.barActions}>
        {actingTenantId != null && (
          <TouchableOpacity onPress={() => dispatch(clearActingTenant())} style={styles.exitBtn}>
            <Text style={styles.exitBtnText}>Exit</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity onPress={() => setOpen(true)} style={styles.changeBtn}>
          <Text style={styles.changeBtnText}>{actingTenantId ? 'Change' : 'Select tenant'}</Text>
        </TouchableOpacity>
      </View>

      <Modal visible={open} animationType="slide" transparent onRequestClose={() => setOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Act as tenant</Text>
            <Text style={styles.modalSubtitle}>Full access to the selected tenant's system</Text>

            <TextInput
              style={styles.search}
              placeholder="Search tenants…"
              value={query}
              onChangeText={setQuery}
              autoCorrect={false}
            />

            <TouchableOpacity
              style={styles.optionRow}
              onPress={() => { dispatch(clearActingTenant()); setOpen(false); }}>
              <Text style={[styles.optionText, !actingTenantId && styles.optionTextActive]}>
                🌐 All tenants (platform view)
              </Text>
              {!actingTenantId && <Text style={styles.check}>✓</Text>}
            </TouchableOpacity>

            <FlatList
              data={filtered}
              keyExtractor={t => String(t.id)}
              style={styles.list}
              keyboardShouldPersistTaps="handled"
              renderItem={({item}) => (
                <TouchableOpacity
                  style={styles.optionRow}
                  onPress={() => {
                    dispatch(setActingTenant({id: item.id, name: item.name}));
                    setOpen(false);
                  }}>
                  <Text style={[styles.optionText, actingTenantId === item.id && styles.optionTextActive]} numberOfLines={1}>
                    {item.name}
                  </Text>
                  {actingTenantId === item.id && <Text style={styles.check}>✓</Text>}
                </TouchableOpacity>
              )}
              ListEmptyComponent={<Text style={styles.empty}>No tenants found</Text>}
            />

            <TouchableOpacity style={styles.closeBtn} onPress={() => setOpen(false)}>
              <Text style={styles.closeBtnText}>Close</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SIZES.padding,
    paddingVertical: 8,
  },
  barActive: {backgroundColor: COLORS.primary},
  barIdle: {backgroundColor: '#374151'},
  barText: {flex: 1, color: '#fff', fontFamily: FONTS.medium, fontSize: 13},
  barActions: {flexDirection: 'row', gap: 8},
  exitBtn: {backgroundColor: 'rgba(255,255,255,0.25)', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6},
  exitBtnText: {color: '#fff', fontFamily: FONTS.medium, fontSize: 12},
  changeBtn: {backgroundColor: '#fff', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6},
  changeBtnText: {color: COLORS.primary, fontFamily: FONTS.bold, fontSize: 12},

  modalBackdrop: {flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'flex-end'},
  modalCard: {backgroundColor: '#fff', borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: SIZES.padding, maxHeight: '80%'},
  modalTitle: {fontSize: 18, fontFamily: FONTS.bold, color: COLORS.text},
  modalSubtitle: {fontSize: 12, fontFamily: FONTS.regular, color: COLORS.textSecondary, marginBottom: 12},
  search: {borderWidth: 1, borderColor: COLORS.border, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, marginBottom: 8, fontFamily: FONTS.regular},
  list: {marginBottom: 8},
  optionRow: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: '#f1f5f9'},
  optionText: {fontSize: 15, fontFamily: FONTS.regular, color: COLORS.text, flex: 1},
  optionTextActive: {color: COLORS.primary, fontFamily: FONTS.bold},
  check: {color: COLORS.primary, fontFamily: FONTS.bold, fontSize: 16, marginLeft: 8},
  empty: {textAlign: 'center', color: COLORS.textSecondary, fontFamily: FONTS.regular, paddingVertical: 20},
  closeBtn: {backgroundColor: '#e5e7eb', borderRadius: 8, paddingVertical: 12, alignItems: 'center'},
  closeBtnText: {color: COLORS.text, fontFamily: FONTS.medium, fontSize: 14},
});

export default TenantSwitcherBar;
