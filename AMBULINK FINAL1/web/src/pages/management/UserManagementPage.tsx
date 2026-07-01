import React, { useEffect, useState } from 'react';
import DataTable from '@/components/data/DataTable';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import apiClient from '@/services/apiClient';
import { formatPhone } from '@/utils/formatters';

const STAFF_ROLES = ['driver', 'hospital_admin', 'fleet_manager', 'hospital_sysadmin', 'dispatcher', 'report_analyst'];
const ALL_ROLES   = ['driver', 'hospital_admin', 'fleet_manager', 'hospital_sysadmin', 'dispatcher', 'report_analyst', 'super_admin', 'client'];

const emptyForm = { fullName: '', phone: '', password: '', role: 'driver', tenantId: '' };

const UserManagementPage: React.FC = () => {
  const [users,   setUsers]   = useState<any[]>([]);
  const [tenants, setTenants] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [roleFilter, setRoleFilter] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [editUser,  setEditUser]  = useState<any>(null);
  const [deleteUser, setDeleteUser] = useState<any>(null);
  const [resetPasswordUser, setResetPasswordUser] = useState<any>(null);
  const [newPassword, setNewPassword] = useState('');
  const [form,    setForm]    = useState({ ...emptyForm });
  const [saving,  setSaving]  = useState(false);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { fetchUsers(); }, [roleFilter]);
  useEffect(() => { fetchTenants(); }, []);

  const fetchUsers = async () => {
    setLoading(true);
    try {
      const res = await apiClient.get('/users', {
        params: roleFilter ? { role: roleFilter } : {},
      });
      setUsers(res.data.data.users || []);
    } catch {
      showToast('Failed to fetch users', 'error');
    } finally {
      setLoading(false);
    }
  };

  const fetchTenants = async () => {
    try {
      const res = await apiClient.get('/tenants');
      setTenants(res.data.data.tenants || []);
    } catch { /* non-critical */ }
  };

  const tenantName = (id: any) => {
    const t = tenants.find(t => t.id === id);
    return t ? t.name : (id ? `Tenant #${id}` : '—');
  };

  // Create staff via correct endpoint
  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiClient.post('/users/staff', {
        fullName: form.fullName,
        phone:    form.phone,
        password: form.password,
        role:     form.role,
        tenantId: form.tenantId ? parseInt(form.tenantId) : undefined,
      });
      showToast('Staff account created successfully', 'success');
      setShowAddModal(false);
      setForm({ ...emptyForm });
      fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to create user', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editUser) return;
    setSaving(true);
    try {
      await apiClient.patch(`/users/${editUser.id}`, {
        fullName: form.fullName || undefined,
        role:     form.role     || undefined,
        tenantId: form.tenantId ? parseInt(form.tenantId) : undefined,
      });
      showToast('User updated successfully', 'success');
      setEditUser(null);
      fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to update user', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (user: any) => {
    try {
      await apiClient.patch(`/users/${user.id}`, { isActive: !user.isActive });
      showToast(`${user.fullName} ${user.isActive ? 'deactivated' : 'activated'}`, 'success');
      fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to update user', 'error');
    }
  };

  const handleResetPassword = async () => {
    if (!resetPasswordUser || !newPassword) return;
    if (newPassword.length < 8) {
      showToast('Password must be at least 8 characters', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiClient.patch(`/users/${resetPasswordUser.id}/reset-password`, { newPassword });
      showToast(`Password reset for ${resetPasswordUser.fullName}`, 'success');
      setResetPasswordUser(null);
      setNewPassword('');
    } catch (err: any) {
      showToast(err.message || 'Failed to reset password', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteUser) return;
    setSaving(true);
    try {
      await apiClient.patch(`/users/${deleteUser.id}`, { isActive: false });
      showToast(`${deleteUser.fullName} has been deactivated and removed from active view`, 'success');
      setDeleteUser(null);
      fetchUsers();
    } catch (err: any) {
      showToast(err.message || 'Failed to remove user', 'error');
    } finally {
      setSaving(false);
    }
  };

  const openEdit = (user: any) => {
    setEditUser(user);
    setForm({ ...emptyForm, fullName: user.fullName || '', role: user.role || 'driver', tenantId: user.tenantId?.toString() || '' });
  };

  const columns = [
    { key: 'id', label: 'ID' },
    { key: 'fullName', label: 'Name' },
    { key: 'phone', label: 'Phone', render: (v: string) => formatPhone(v) },
    { key: 'role', label: 'Role', render: (v: string) => v.replace(/_/g, ' ') },
    { key: 'tenantId', label: 'Tenant', render: (v: any) => tenantName(v) },
    {
      key: 'isActive',
      label: 'Status',
      render: (v: boolean) => (
        <span className={`px-3 py-1 rounded-full text-xs font-medium ${v ? 'bg-green-100 text-green-800' : 'bg-red-100 text-red-800'}`}>
          {v ? 'Active' : 'Inactive'}
        </span>
      ),
    },
    {
      key: 'actions',
      label: 'Actions',
      render: (_: any, row: any) => (
        <div className="flex flex-wrap gap-1">
          <Button size="sm" variant="secondary" onClick={() => openEdit(row)}>Edit</Button>
          <Button size="sm" variant="secondary" onClick={() => { setResetPasswordUser(row); setNewPassword(''); }}>
            Reset Password
          </Button>
          {row.isActive
            ? <Button size="sm" variant="danger" onClick={() => handleToggleActive(row)}>Deactivate</Button>
            : <Button size="sm" variant="success" onClick={() => handleToggleActive(row)}>Activate</Button>
          }
          <Button size="sm" variant="danger" onClick={() => setDeleteUser(row)}>Delete</Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold text-gray-900">User Management</h1>
        <Button variant="primary" onClick={() => { setForm({ ...emptyForm }); setShowAddModal(true); }}>
          + Create Staff Account
        </Button>
      </div>

      <div className="bg-white rounded-lg shadow p-4">
        <label className="block text-sm font-medium text-gray-700 mb-2">Filter by Role</label>
        <select value={roleFilter} onChange={e => setRoleFilter(e.target.value)}
          className="w-48 px-3 py-2 border border-gray-300 rounded-md">
          <option value="">All Roles</option>
          {ALL_ROLES.map(r => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
        </select>
      </div>

      <DataTable columns={columns} data={users} loading={loading} />

      {/* Create Staff Account Modal */}
      <Modal isOpen={showAddModal} onClose={() => setShowAddModal(false)} title="Create Staff Account" size="md">
        <form onSubmit={handleAdd} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input required value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="Dr. Jane Doe" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Phone Number</label>
            <input required type="tel" value={form.phone} onChange={e => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="+256771234567" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Password</label>
            <input required type="password" value={form.password} onChange={e => setForm({ ...form, password: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" placeholder="Min 8 chars" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
            <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md">
              {STAFF_ROLES.map(r => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Assign to Tenant</label>
            <select value={form.tenantId} onChange={e => setForm({ ...form, tenantId: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md">
              <option value="">No Tenant (System-wide)</option>
              {tenants.filter(t => t.isActive).map(t => (
                <option key={t.id} value={t.id}>{t.name} — {t.district}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowAddModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Create Account</Button>
          </div>
        </form>
      </Modal>

      {/* Edit User Modal */}
      <Modal isOpen={!!editUser} onClose={() => setEditUser(null)} title="Edit User" size="md">
        <form onSubmit={handleEdit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name</label>
            <input value={form.fullName} onChange={e => setForm({ ...form, fullName: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Role</label>
            <select value={form.role} onChange={e => setForm({ ...form, role: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md">
              {ALL_ROLES.map(r => <option key={r} value={r}>{r.replace(/_/g, ' ')}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Assign to Tenant</label>
            <select value={form.tenantId} onChange={e => setForm({ ...form, tenantId: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md">
              <option value="">No Tenant</option>
              {tenants.map(t => (
                <option key={t.id} value={t.id}>{t.name} — {t.district}</option>
              ))}
            </select>
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setEditUser(null)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={saving}>Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm Modal */}
      <Modal isOpen={!!deleteUser} onClose={() => setDeleteUser(null)} title="Remove User" size="sm">
        <div className="space-y-4">
          <p className="text-gray-600">
            Are you sure you want to remove <strong>{deleteUser?.fullName}</strong>?
            Their account will be deactivated and they will no longer be able to log in.
          </p>
          <div className="flex justify-end space-x-3">
            <Button variant="secondary" onClick={() => setDeleteUser(null)}>Cancel</Button>
            <Button variant="danger" loading={saving} onClick={handleDelete}>Remove User</Button>
          </div>
        </div>
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        isOpen={!!resetPasswordUser}
        onClose={() => { setResetPasswordUser(null); setNewPassword(''); }}
        title="Reset User Password"
        size="sm"
      >
        <div className="space-y-4">
          <p className="text-gray-600 text-sm">
            Set a new password for <strong>{resetPasswordUser?.fullName}</strong>.
            Their current session will be invalidated and they must log in with the new password.
          </p>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">New Password</label>
            <input
              type="password"
              value={newPassword}
              onChange={e => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, upper+lower+number"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-red-500 focus:border-red-500"
            />
          </div>
          <div className="flex justify-end space-x-3">
            <Button variant="secondary" onClick={() => { setResetPasswordUser(null); setNewPassword(''); }}>
              Cancel
            </Button>
            <Button variant="primary" loading={saving} onClick={handleResetPassword}>
              Reset Password
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

export default UserManagementPage;
