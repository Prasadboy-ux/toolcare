'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ROLES, ROLE_LABELS, type RoleName } from '@toolcare/domain';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { Pagination } from '@/components/ui/pagination';
import { apiRequest } from '@/lib/api-client';

interface UserRow {
  id: string;
  username: string;
  email: string;
  fullName: string;
  status: string;
  role: RoleName;
  departmentName: string | null;
  mfaEnabled: boolean;
  lockedUntil: string | null;
}

export function UsersListClient() {
  const [rows, setRows] = useState<UserRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [role, setRole] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (search.trim()) qs.set('search', search.trim());
    if (status) qs.set('status', status);
    if (role) qs.set('role', role);

    void apiRequest<{ data: UserRow[]; meta: { total: number } }>(
      `/api/v1/admin/users?${qs.toString()}`,
    ).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setError(null);
      setRows(res.data.data);
      setTotal(res.data.meta.total);
    });

    return () => {
      cancelled = true;
    };
  }, [page, search, status, role]);

  return (
    <div className="flex flex-col gap-4">
      <div className="border-border shadow-card grid gap-3 rounded-(--radius-card) border bg-white p-4 sm:grid-cols-3">
        <FormField id="users-search" label="Search">
          <input
            id="users-search"
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Name, email or username"
            className={inputClasses}
          />
        </FormField>
        <FormField id="users-status" label="Status">
          <select
            id="users-status"
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className={selectClasses}
          >
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="PENDING">Pending activation</option>
            <option value="SUSPENDED">Suspended</option>
            <option value="DEACTIVATED">Deactivated</option>
          </select>
        </FormField>
        <FormField id="users-role" label="Role">
          <select
            id="users-role"
            value={role}
            onChange={(e) => {
              setPage(1);
              setRole(e.target.value);
            }}
            className={selectClasses}
          >
            <option value="">All roles</option>
            {ROLES.map((r) => (
              <option key={r} value={r}>
                {ROLE_LABELS[r]}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <div className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3 font-semibold">Name</th>
              <th className="px-4 py-3 font-semibold">Email</th>
              <th className="px-4 py-3 font-semibold">Role</th>
              <th className="px-4 py-3 font-semibold">Department</th>
              <th className="px-4 py-3 font-semibold">Status</th>
              <th className="px-4 py-3 font-semibold">MFA</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {loading ? (
              <tr>
                <td colSpan={6} className="text-muted px-4 py-8 text-center">
                  Loading users…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-muted px-4 py-8 text-center">
                  No users match the selected filters.
                </td>
              </tr>
            ) : (
              rows.map((user) => (
                <tr key={user.id} className="hover:bg-bg/60">
                  <td className="px-4 py-3">
                    <Link
                      href={`/admin/users/${user.id}`}
                      className="text-royal-strong font-medium hover:underline"
                    >
                      {user.fullName}
                    </Link>
                  </td>
                  <td className="text-muted px-4 py-3 break-all">{user.email}</td>
                  <td className="px-4 py-3">{ROLE_LABELS[user.role]}</td>
                  <td className="text-muted px-4 py-3">{user.departmentName ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className="font-medium">{user.status}</span>
                    {user.lockedUntil && new Date(user.lockedUntil) > new Date() ? (
                      <span className="text-status-overdue ms-2 text-xs font-semibold">Locked</span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3">{user.mfaEnabled ? 'On' : 'Off'}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} pageSize={25} total={total} onPageChange={setPage} />
    </div>
  );
}
