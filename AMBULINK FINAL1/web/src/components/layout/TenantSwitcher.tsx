/**
 * Super-admin tenant context switcher.
 *
 * Lets the platform owner pick which tenant to "act as". Once a tenant is
 * selected, the api client attaches X-Act-As-Tenant on every request (so all
 * pages — live map, ambulances, drivers, users, reports, deployments — scope to
 * that tenant) and the live map watches that tenant's realtime channel. Choosing
 * "All tenants" exits the context back to the global platform view.
 *
 * Rendered only for super_admin.
 */
import React, { useEffect, useRef, useState } from 'react';
import { useAuthStore } from '@/stores/authStore';
import apiClient from '@/services/apiClient';

interface TenantOption {
  id: number;
  name: string;
}

const TenantSwitcher: React.FC = () => {
  const { user, actingTenantId, actingTenantName, setActingTenant, clearActingTenant } = useAuthStore();
  const [tenants, setTenants] = useState<TenantOption[]>([]);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  // Only the platform owner gets the switcher
  const isSuperAdmin = user?.role === 'super_admin';

  useEffect(() => {
    if (!isSuperAdmin) return;
    apiClient
      .get('/tenants?limit=500')
      .then((res) => {
        const list: TenantOption[] = (res.data?.data?.tenants ?? []).map((t: any) => ({
          id: t.id,
          name: t.name,
        }));
        setTenants(list);
      })
      .catch(() => {});
  }, [isSuperAdmin]);

  // Close dropdown on outside click
  useEffect(() => {
    const handler = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  if (!isSuperAdmin) return null;

  const select = (t: TenantOption | null) => {
    if (t) setActingTenant(t.id, t.name);
    else clearActingTenant();
    setOpen(false);
  };

  return (
    <div className="relative" ref={ref}>
      <button
        onClick={() => setOpen((v) => !v)}
        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium border transition-colors max-w-[220px] ${
          actingTenantId
            ? 'bg-red-50 border-red-300 text-red-700'
            : 'bg-gray-50 border-gray-300 text-gray-700 hover:bg-gray-100'
        }`}
        title="Select which tenant to manage"
      >
        <span className="text-base">🏥</span>
        <span className="truncate">
          {actingTenantName ? actingTenantName : 'All tenants'}
        </span>
        <svg className="w-4 h-4 flex-shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {open && (
        <div className="absolute left-0 mt-2 w-72 bg-white rounded-xl shadow-lg border border-gray-100 overflow-hidden z-50">
          <div className="px-4 py-2.5 border-b">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Act as tenant</p>
            <p className="text-xs text-gray-400 mt-0.5">Full access to the selected tenant's system</p>
          </div>
          <div className="max-h-80 overflow-y-auto py-1">
            <button
              onClick={() => select(null)}
              className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 flex items-center justify-between ${
                !actingTenantId ? 'text-red-600 font-medium' : 'text-gray-700'
              }`}
            >
              <span>🌐 All tenants (platform view)</span>
              {!actingTenantId && <span>✓</span>}
            </button>
            {tenants.map((t) => (
              <button
                key={t.id}
                onClick={() => select(t)}
                className={`w-full text-left px-4 py-2 text-sm hover:bg-gray-50 flex items-center justify-between ${
                  actingTenantId === t.id ? 'text-red-600 font-medium' : 'text-gray-700'
                }`}
              >
                <span className="truncate">{t.name}</span>
                {actingTenantId === t.id && <span className="flex-shrink-0 ml-2">✓</span>}
              </button>
            ))}
            {tenants.length === 0 && (
              <p className="px-4 py-3 text-sm text-gray-400">No tenants found</p>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TenantSwitcher;
