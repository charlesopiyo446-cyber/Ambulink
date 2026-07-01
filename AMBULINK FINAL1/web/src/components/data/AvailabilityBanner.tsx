/**
 * AvailabilityBanner — life-safety readiness strip for a tenant.
 *
 * Surfaces the per-tenant availability snapshot (GET /tenants/availability) so an
 * admin/sysadmin instantly sees whether the tenant can actually respond to an
 * emergency right now:
 *   • ambulances below the minimum floor, and
 *   • whether ANY admin is online to APPROVE a release.
 *
 * The "0 admins online" case is the critical one: emergencies cannot be approved
 * (we deliberately do NOT auto-approve), so they would escalate/fail. This banner is
 * the operational guard for that — it shows a loud RED alert so a sysadmin can get an
 * admin online (or use the on-call rota). Polls every 15 s. Hidden when all-clear.
 */
import React, { useEffect, useState } from 'react';
import apiClient from '@/services/apiClient';
import { useAuthStore } from '@/stores/authStore';

interface Availability {
  ambulances: { available: number; floor: number; level: string };
  admins: { available: number; online: number; floor: number; level: string };
  level: string;
  compliant: boolean;
  policyEnabled: boolean;
}

const ADMIN_ROLES = ['hospital_admin', 'hospital_sysadmin', 'super_admin'];

const AvailabilityBanner: React.FC = () => {
  const user = useAuthStore((s) => s.user);
  const actingTenantId = useAuthStore((s) => (s as any).actingTenantId);
  const [snap, setSnap] = useState<Availability | null>(null);

  const canSee = ADMIN_ROLES.includes(user?.role || '');
  // Super admin must have picked a tenant for the snapshot to be meaningful.
  const ready = canSee && (user?.role !== 'super_admin' || !!actingTenantId);

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    const pull = async () => {
      try {
        const res = await apiClient.get('/tenants/availability');
        if (alive) setSnap(res.data?.data ?? null);
      } catch { /* ignore */ }
    };
    pull();
    const t = setInterval(pull, 15000);
    return () => { alive = false; clearInterval(t); };
  }, [ready, actingTenantId]);

  if (!ready || !snap || !snap.policyEnabled) return null;

  const noAdminOnline = (snap.admins?.online ?? 1) === 0;
  const ambBelow = snap.ambulances && snap.ambulances.available < snap.ambulances.floor;
  const ambAt = snap.ambulances && snap.ambulances.available === snap.ambulances.floor;

  // All clear → don't nag.
  if (!noAdminOnline && !ambBelow && !ambAt) return null;

  const red = noAdminOnline || ambBelow;
  const cls = red
    ? 'bg-red-600 border-red-700 text-white'
    : 'bg-amber-100 border-amber-300 text-amber-900';

  return (
    <div className={`rounded-lg border px-4 py-3 flex items-start gap-3 ${cls}`}>
      <span className="text-xl leading-none">{red ? '🛑' : '⚠️'}</span>
      <div className="text-sm">
        <p className="font-bold">
          {noAdminOnline
            ? 'No admin online — emergencies cannot be approved'
            : ambBelow
            ? 'Ambulance availability below the safety floor'
            : 'Availability at the minimum floor'}
        </p>
        <p className={red ? 'text-red-100' : 'text-amber-800'}>
          Ambulances available: <b>{snap.ambulances.available}</b> (floor {snap.ambulances.floor})
          {'  ·  '}
          Admins online: <b>{snap.admins.online}</b> / on-duty {snap.admins.available} (floor {snap.admins.floor})
          {noAdminOnline && ' — get an admin online or use the on-call rota so releases can be approved within 60 s.'}
        </p>
      </div>
    </div>
  );
};

export default AvailabilityBanner;
