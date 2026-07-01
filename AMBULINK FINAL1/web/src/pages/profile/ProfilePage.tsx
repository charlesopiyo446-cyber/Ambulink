import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuthStore } from '@/stores/authStore';
import Button from '@/components/ui/Button';
import Modal from '@/components/ui/Modal';
import { showToast } from '@/components/ui/Toast';
import { formatPhone } from '@/utils/formatters';
import apiClient from '@/services/apiClient';

interface FullProfile {
  id: number;
  role: string;
  fullName: string;
  phone: string;
  nationalId?: string;
  age?: number;
  sex?: string;
  location?: string;
  bloodGroup?: string;
  allergies?: string;
  chronicConditions?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  tenantId?: number;
  isActive: boolean;
  isVerified: boolean;
  createdAt?: string;
}

const SEX_OPTIONS = ['male', 'female', 'other'];
const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];

function getPasswordStrength(pw: string): { label: string; color: string } {
  if (!pw) return { label: '', color: '' };
  const hasUpper = /[A-Z]/.test(pw);
  const hasLower = /[a-z]/.test(pw);
  const hasDigit = /\d/.test(pw);
  const long = pw.length >= 8;
  if (long && hasUpper && hasLower && hasDigit) return { label: 'Strong', color: 'text-green-600' };
  if (long) return { label: 'Medium', color: 'text-yellow-600' };
  return { label: 'Weak', color: 'text-red-600' };
}

const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const { user, logout } = useAuthStore();
  const [profile, setProfile] = useState<FullProfile | null>(null);
  const [showPwModal, setShowPwModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [saving, setSaving] = useState(false);

  // Edit profile form state
  const [editForm, setEditForm] = useState({
    fullName: '',
    age: '',
    sex: '',
    location: '',
    bloodGroup: '',
    allergies: '',
    chronicConditions: '',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });
  const [editSaving, setEditSaving] = useState(false);

  useEffect(() => {
    apiClient.get('/users/me').then(res => {
      const u: FullProfile = res.data?.data?.user || null;
      setProfile(u);
      if (u) {
        setEditForm({
          fullName: u.fullName || '',
          age: u.age != null ? String(u.age) : '',
          sex: u.sex || '',
          location: u.location || '',
          bloodGroup: u.bloodGroup || '',
          allergies: u.allergies || '',
          chronicConditions: u.chronicConditions || '',
          emergencyContactName: u.emergencyContactName || '',
          emergencyContactPhone: u.emergencyContactPhone || '',
        });
      }
    }).catch(() => {});
  }, []);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      showToast('New passwords do not match', 'error');
      return;
    }
    if (pwForm.newPassword.length < 8) {
      showToast('New password must be at least 8 characters', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiClient.patch('/users/me/password', {
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      showToast('Password changed successfully', 'success');
      setShowPwModal(false);
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (err: any) {
      showToast(
        err.response?.data?.error?.message || err.response?.data?.message || 'Failed to change password',
        'error',
      );
    } finally {
      setSaving(false);
    }
  };

  // UC-C13: export all personal data (Uganda DPA 2019) as a downloadable JSON file.
  const handleExportData = async () => {
    setSaving(true);
    try {
      const res = await apiClient.get('/users/me/data-export');
      const blob = new Blob([JSON.stringify(res.data?.data ?? res.data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ambulink-my-data-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('Your data has been downloaded', 'success');
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Failed to export data', 'error');
    } finally {
      setSaving(false);
    }
  };

  // UC-C14: permanently delete the account (Uganda DPA 2019 right to erasure).
  const handleDeleteAccount = async () => {
    setDeleting(true);
    try {
      await apiClient.delete('/users/me');
      showToast('Your account has been deleted', 'success');
      await logout();
      navigate('/login');
    } catch (err: any) {
      showToast(err.response?.data?.error?.message || err.message || 'Failed to delete account', 'error');
      setDeleting(false);
    }
  };

  const handleEditProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editForm.fullName.trim()) {
      showToast('Full name is required', 'error');
      return;
    }
    if (editForm.age && (isNaN(Number(editForm.age)) || Number(editForm.age) < 1 || Number(editForm.age) > 120)) {
      showToast('Please enter a valid age (1–120)', 'error');
      return;
    }
    setEditSaving(true);
    try {
      const payload: Record<string, unknown> = {
        fullName: editForm.fullName.trim(),
        emergencyContactName: editForm.emergencyContactName.trim() || undefined,
        emergencyContactPhone: editForm.emergencyContactPhone.trim() || undefined,
      };
      if (editForm.age) payload.age = parseInt(editForm.age);
      if (editForm.sex) payload.sex = editForm.sex;
      if (editForm.location.trim()) payload.location = editForm.location.trim();
      if (editForm.bloodGroup) payload.bloodGroup = editForm.bloodGroup;
      if (editForm.allergies.trim()) payload.allergies = editForm.allergies.trim();
      if (editForm.chronicConditions.trim()) payload.chronicConditions = editForm.chronicConditions.trim();

      await apiClient.patch('/users/me', payload);
      setProfile(prev => prev ? { ...prev, ...payload, fullName: editForm.fullName.trim() } as FullProfile : prev);
      showToast('Profile updated successfully', 'success');
      setShowEditModal(false);
    } catch (err: any) {
      showToast(
        err.response?.data?.error?.message || err.response?.data?.message || 'Failed to update profile',
        'error',
      );
    } finally {
      setEditSaving(false);
    }
  };

  if (!user) return null;

  const displayName = profile?.fullName || user.fullName;
  const displayPhone = profile?.phone || user.phone;
  const pwStrength = getPasswordStrength(pwForm.newPassword);

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold text-gray-900">Profile</h1>
        <p className="text-gray-600">Manage your account details</p>
      </div>

      {/* Profile Card */}
      <div className="bg-white rounded-lg shadow p-6">
        <div className="flex items-center space-x-4 mb-6">
          <div className="w-20 h-20 bg-red-100 rounded-full flex items-center justify-center text-red-600 text-3xl font-bold">
            {displayName.charAt(0).toUpperCase()}
          </div>
          <div>
            <h2 className="text-xl font-semibold text-gray-900">{displayName}</h2>
            <p className="text-gray-500 capitalize text-sm">{user.role.replace(/_/g, ' ')}</p>
            {profile?.isVerified && (
              <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-green-100 text-green-800 mt-1">
                ✓ Verified
              </span>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <ProfileField label="Phone Number" value={formatPhone(displayPhone)} />
          <ProfileField label="User ID" value={`#${user.id}`} />
          {profile?.age != null && <ProfileField label="Age" value={`${profile.age} years`} />}
          {profile?.sex && (
            <ProfileField label="Sex" value={profile.sex.charAt(0).toUpperCase() + profile.sex.slice(1)} />
          )}
          {profile?.location && <ProfileField label="Location" value={profile.location} />}
          {profile?.nationalId && <ProfileField label="National ID" value={profile.nationalId} />}
          {user.tenantId && <ProfileField label="Tenant ID" value={`#${user.tenantId}`} />}
          {profile?.bloodGroup && <ProfileField label="Blood Group" value={profile.bloodGroup} />}
          {profile?.allergies && <ProfileField label="Allergies" value={profile.allergies} />}
          {profile?.chronicConditions && <ProfileField label="Chronic Conditions" value={profile.chronicConditions} />}
          {profile?.emergencyContactName && <ProfileField label="Emergency Contact" value={profile.emergencyContactName} />}
          {profile?.emergencyContactPhone && (
            <ProfileField label="Emergency Phone" value={formatPhone(profile.emergencyContactPhone)} />
          )}
          {profile?.createdAt && (
            <ProfileField label="Member Since" value={new Date(profile.createdAt).toLocaleDateString()} />
          )}
        </div>
      </div>

      {/* Account Actions */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-semibold text-gray-900 mb-4">Account Actions</h3>
        <div className="space-y-3">
          <Button variant="secondary" className="w-full" onClick={() => setShowEditModal(true)}>
            Edit Profile
          </Button>
          <Button variant="secondary" className="w-full" onClick={() => setShowPwModal(true)}>
            Change Password
          </Button>
          <Button variant="secondary" className="w-full" onClick={handleExportData} disabled={saving}>
            Export My Data
          </Button>
          <Button variant="danger" onClick={handleLogout} className="w-full">
            Logout
          </Button>
          <button
            type="button"
            onClick={() => { setDeleteConfirm(''); setShowDeleteModal(true); }}
            className="w-full text-sm text-red-600 hover:text-red-700 hover:underline pt-1"
          >
            Delete My Account
          </button>
        </div>
      </div>

      {/* Edit Profile Modal */}
      <Modal isOpen={showEditModal} onClose={() => setShowEditModal(false)} title="Edit Profile">
        <form onSubmit={handleEditProfile} className="space-y-4 max-h-[70vh] overflow-y-auto pr-1">
          {/* Basic Info */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Full Name <span className="text-red-500">*</span></label>
            <input
              type="text"
              required
              value={editForm.fullName}
              onChange={e => setEditForm(f => ({ ...f, fullName: e.target.value }))}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Age</label>
              <input
                type="number"
                min="1"
                max="120"
                value={editForm.age}
                onChange={e => setEditForm(f => ({ ...f, age: e.target.value }))}
                placeholder="e.g. 30"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Sex</label>
              <select
                value={editForm.sex}
                onChange={e => setEditForm(f => ({ ...f, sex: e.target.value }))}
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
              >
                <option value="">— Select —</option>
                {SEX_OPTIONS.map(s => (
                  <option key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Location / Address</label>
            <input
              type="text"
              value={editForm.location}
              onChange={e => setEditForm(f => ({ ...f, location: e.target.value }))}
              placeholder="e.g. Gulu, Uganda"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
            />
          </div>

          {/* Medical Info */}
          <div className="border-t pt-4">
            <p className="text-sm font-semibold text-gray-700 mb-3">Medical Information</p>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Blood Group</label>
              <div className="flex flex-wrap gap-2">
                {BLOOD_GROUPS.map(bg => (
                  <button
                    key={bg}
                    type="button"
                    onClick={() => setEditForm(f => ({ ...f, bloodGroup: f.bloodGroup === bg ? '' : bg }))}
                    className={`px-3 py-1.5 rounded border text-sm font-medium transition-colors ${
                      editForm.bloodGroup === bg
                        ? 'border-red-500 bg-red-50 text-red-700'
                        : 'border-gray-300 text-gray-700 hover:border-gray-400'
                    }`}
                  >
                    {bg}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-3">
              <label className="block text-sm font-medium text-gray-700 mb-1">Known Allergies</label>
              <textarea
                value={editForm.allergies}
                onChange={e => setEditForm(f => ({ ...f, allergies: e.target.value }))}
                rows={2}
                placeholder="e.g. Penicillin, Sulfa drugs (optional)"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm resize-none"
              />
            </div>

            <div className="mt-3">
              <label className="block text-sm font-medium text-gray-700 mb-1">Chronic Conditions</label>
              <textarea
                value={editForm.chronicConditions}
                onChange={e => setEditForm(f => ({ ...f, chronicConditions: e.target.value }))}
                rows={2}
                placeholder="e.g. Diabetes, Hypertension (optional)"
                className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm resize-none"
              />
            </div>
          </div>

          {/* Emergency Contact */}
          <div className="border-t pt-4">
            <p className="text-sm font-semibold text-gray-700 mb-3">Emergency Contact</p>
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Contact Name</label>
                <input
                  type="text"
                  value={editForm.emergencyContactName}
                  onChange={e => setEditForm(f => ({ ...f, emergencyContactName: e.target.value }))}
                  placeholder="Enter emergency contact name"
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
                />
              </div>
              <div>
                <label className="block text-sm font-medium text-gray-700 mb-1">Contact Phone</label>
                <input
                  type="tel"
                  value={editForm.emergencyContactPhone}
                  onChange={e => setEditForm(f => ({ ...f, emergencyContactPhone: e.target.value }))}
                  placeholder="+256..."
                  className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end space-x-3 pt-2 border-t">
            <Button type="button" variant="secondary" onClick={() => setShowEditModal(false)}>Cancel</Button>
            <Button type="submit" variant="primary" loading={editSaving}>Save Changes</Button>
          </div>
        </form>
      </Modal>

      {/* Change Password Modal */}
      <Modal isOpen={showPwModal} onClose={() => setShowPwModal(false)} title="Change Password" size="sm">
        <form onSubmit={handleChangePassword} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Current Password</label>
            <input
              type="password"
              required
              value={pwForm.currentPassword}
              onChange={e => setPwForm({ ...pwForm, currentPassword: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">New Password</label>
            <input
              type="password"
              required
              value={pwForm.newPassword}
              onChange={e => setPwForm({ ...pwForm, newPassword: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
              placeholder="Min 8 chars, upper+lower+number"
            />
            {pwStrength.label && (
              <p className={`text-xs mt-1 font-medium ${pwStrength.color}`}>
                Password Strength: {pwStrength.label}
              </p>
            )}
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Confirm New Password</label>
            <input
              type="password"
              required
              value={pwForm.confirmPassword}
              onChange={e => setPwForm({ ...pwForm, confirmPassword: e.target.value })}
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
            />
            {pwForm.confirmPassword && pwForm.newPassword !== pwForm.confirmPassword && (
              <p className="text-xs mt-1 text-red-600">Passwords do not match</p>
            )}
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => { setShowPwModal(false); setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' }); }}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" loading={saving}>Change Password</Button>
          </div>
        </form>
      </Modal>

      {/* Delete Account Modal (UC-C14) */}
      <Modal isOpen={showDeleteModal} onClose={() => setShowDeleteModal(false)} title="Delete Account" size="sm">
        <div className="space-y-4">
          <p className="text-sm text-gray-700">
            This permanently deletes your account and personal data. This action <strong>cannot be undone</strong>.
          </p>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Type <span className="font-mono text-red-600">DELETE</span> to confirm
            </label>
            <input
              type="text"
              value={deleteConfirm}
              onChange={e => setDeleteConfirm(e.target.value)}
              placeholder="DELETE"
              className="w-full px-3 py-2 border border-gray-300 rounded-md focus:outline-none focus:ring-red-500 focus:border-red-500 sm:text-sm"
            />
          </div>
          <div className="flex justify-end space-x-3 pt-2">
            <Button type="button" variant="secondary" onClick={() => setShowDeleteModal(false)}>Cancel</Button>
            <Button
              type="button"
              variant="danger"
              loading={deleting}
              disabled={deleteConfirm !== 'DELETE'}
              onClick={handleDeleteAccount}
            >
              Delete Permanently
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
};

const ProfileField: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div>
    <div className="text-xs font-medium text-gray-500 uppercase tracking-wide">{label}</div>
    <div className="mt-1 text-sm font-medium text-gray-900">{value}</div>
  </div>
);

export default ProfilePage;
