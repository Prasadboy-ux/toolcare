'use client';

import { Check, Minus } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { RoleName } from '@toolcare/domain';
import { inputClasses } from '@/components/ui/form-field';
import { ROLE_LABELS } from '@/lib/role-labels';

interface RoleInfo {
  id: string;
  name: RoleName;
  description: string | null;
  userCount: number;
  permissionCodes: string[];
}

interface PermissionInfo {
  id: string;
  code: string;
  description: string | null;
}

export function RolesMatrixClient({
  roles,
  permissions,
}: {
  roles: RoleInfo[];
  permissions: PermissionInfo[];
}) {
  const [filter, setFilter] = useState('');

  const filteredPermissions = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return permissions;
    return permissions.filter(
      (p) => p.code.toLowerCase().includes(q) || (p.description ?? '').toLowerCase().includes(q),
    );
  }, [permissions, filter]);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {roles.map((r) => (
          <div
            key={r.id}
            className="border-border shadow-card flex flex-col justify-between gap-2 rounded-(--radius-card) border bg-white p-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-navy text-sm font-semibold">{ROLE_LABELS[r.name]}</h2>
              <span className="bg-bg text-navy rounded-full px-2.5 py-0.5 text-xs font-semibold tabular-nums">
                {r.userCount.toLocaleString('en-US')} user(s)
              </span>
            </div>
            <p className="text-muted text-xs">{r.description}</p>
            <p className="text-royal-strong text-xs font-medium tabular-nums">
              {r.permissionCodes.length} granted permission(s)
            </p>
          </div>
        ))}
      </div>

      <div className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-navy text-base font-semibold">Least-privilege permission matrix</h2>
          <input
            type="search"
            aria-label="Filter permissions"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter capability (e.g. compliance, security)…"
            className={`${inputClasses} w-72`}
          />
        </div>

        <div
          role="region"
          aria-label="Least-privilege permission matrix table"
          tabIndex={0}
          className="focus-visible:outline-royal overflow-x-auto focus-visible:outline-2"
        >
          <table className="w-full text-left text-xs">
            <thead className="border-border bg-bg text-muted border-b uppercase">
              <tr>
                <th className="px-3 py-2.5 font-medium">Permission</th>
                {roles.map((r) => (
                  <th key={r.id} className="px-3 py-2.5 text-center font-medium whitespace-nowrap">
                    {ROLE_LABELS[r.name]}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {filteredPermissions.map((perm) => (
                <tr key={perm.id} className="hover:bg-bg/40">
                  <td className="px-3 py-2.5">
                    <div className="text-navy font-mono font-semibold">{perm.code}</div>
                    <div className="text-muted text-[11px]">{perm.description ?? '—'}</div>
                  </td>
                  {roles.map((r) => {
                    const granted = r.permissionCodes.includes(perm.code);
                    return (
                      <td key={r.id} className="px-3 py-2.5 text-center">
                        {granted ? (
                          <span className="bg-status-ok-bg text-status-ok inline-flex size-6 items-center justify-center rounded-full">
                            <Check size={14} aria-hidden="true" />
                            <span className="sr-only">{`${perm.code} granted to ${r.name}`}</span>
                          </span>
                        ) : (
                          <span className="text-muted/50 inline-flex size-6 items-center justify-center">
                            <Minus size={14} aria-hidden="true" />
                            <span className="sr-only">{`${perm.code} denied for ${r.name}`}</span>
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
