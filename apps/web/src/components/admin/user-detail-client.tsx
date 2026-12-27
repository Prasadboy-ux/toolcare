'use client';

import { useState } from 'react';
import { formatDate, ROLES, type RoleName } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { ROLE_LABELS } from '@/lib/role-labels';
import { apiRequest } from '@/lib/api-client';

interface UserDetail {
  id: string;
  username: string;
  email: string;
  fullName: string;
  status: string;
  role: RoleName;
  departmentId: string | null;
  mfaEnabled: boolean;
  mfaEnforcedByAdmin: boolean;
  lockedUntil: string | null;
  lastLoginAt: string | null;
}

interface DepartmentOption {
  id: string;
  name: string;
}

interface ActivityItem {
  id: string;
  occurredAt: string;
  action: string;
  entityType: string;
  entityId: string | null;
}

interface LoginAttemptItem {
  id: string;
  usernameOrEmail: string;
  ipAddress: string | null;
  succeeded: boolean;
  attemptedAt: string;
}

export function UserDetailClient({
  initialUser,
  actorId,
  actorRole,
  departments,
  activity,
  loginAttempts = [],
  timeZone = 'UTC',
}: {
  initialUser: UserDetail;
  actorId: string;
  actorRole: RoleName;
  departments: DepartmentOption[];
  activity: ActivityItem[];
  loginAttempts?: LoginAttemptItem[];
  timeZone?: string;
}) {
  const [user, setUser] = useState(initialUser);
  const [fullName, setFullName] = useState(initialUser.fullName);
  const [departmentId, setDepartmentId] = useState(initialUser.departmentId ?? '');
  const [role, setRole] = useState<RoleName>(initialUser.role);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [reauthAction, setReauthAction] = useState<{
    label: string;
    run: () => Promise<void>;
  } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const canModify =
    (actorRole === 'SUPER_ADMIN' || user.role !== 'SUPER_ADMIN') && user.status !== 'DEACTIVATED';
  const assignableRoles =
    actorRole === 'SUPER_ADMIN' ? ROLES : ROLES.filter((r) => r !== 'SUPER_ADMIN');

  async function saveChanges() {
    setMessage(null);
    const res = await apiRequest<{ data: UserDetail }>(`/api/v1/admin/users/${user.id}`, {
      method: 'PATCH',
      body: { fullName: fullName.trim(), departmentId: departmentId || null, role },
    });
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthAction({ label: 'change this user’s role', run: saveChanges });
        return;
      }
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setUser(res.data.data);
    setReauthAction(null);
    setMessage({ ok: true, text: 'User updated.' });
  }

  async function runPostAction(
    path: string,
    label: string,
    successText: string,
    method: 'POST' | 'DELETE' = 'POST',
    body?: Record<string, unknown>,
  ) {
    setMessage(null);
    const res = await apiRequest<{ data?: UserDetail }>(`/api/v1/admin/users/${user.id}${path}`, {
      method,
      ...(body ? { body } : {}),
    });
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthAction({
          label,
          run: () => runPostAction(path, label, successText, method, body),
        });
        return;
      }
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    if (res.data.data) setUser(res.data.data);
    setReauthAction(null);
    setConfirmDelete(false);
    setMessage({ ok: true, text: successText });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <div className="flex flex-col gap-6 lg:col-span-2">
        {message ? (
          <p
            role="alert"
            className={`rounded-lg p-3 text-sm font-medium ${
              message.ok
                ? 'bg-status-available-bg text-status-available'
                : 'bg-status-overdue-bg text-status-overdue'
            }`}
          >
            {message.text}
          </p>
        ) : null}

        <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
          <h2 className="text-navy text-lg font-semibold">Profile &amp; role</h2>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void saveChanges();
            }}
            className="mt-4 grid gap-4 sm:grid-cols-2"
          >
            <FormField id="ud-fullname" label="Full name">
              <input
                id="ud-fullname"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                disabled={!canModify}
                className={inputClasses}
              />
            </FormField>
            <FormField id="ud-dept" label="Department">
              <select
                id="ud-dept"
                value={departmentId}
                onChange={(e) => setDepartmentId(e.target.value)}
                disabled={!canModify}
                className={selectClasses}
              >
                <option value="">No department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="ud-role" label="Role">
              <select
                id="ud-role"
                value={role}
                onChange={(e) => setRole(e.target.value as RoleName)}
                disabled={!canModify || actorId === user.id}
                className={selectClasses}
              >
                {assignableRoles.map((r) => (
                  <option key={r} value={r}>
                    {ROLE_LABELS[r]}
                  </option>
                ))}
              </select>
            </FormField>
            <div className="flex flex-col justify-end gap-0.5 text-xs">
              <span className="text-muted">Status: {user.status}</span>
              <span className="text-muted">
                MFA: {user.mfaEnabled ? 'Enrolled & active' : 'Not enrolled'}
                {user.mfaEnforcedByAdmin ? ' (Mandatory by admin)' : ''}
              </span>
              <span className="text-muted">
                Last login:{' '}
                {user.lastLoginAt ? formatDate(new Date(user.lastLoginAt), timeZone) : 'Never'}
              </span>
            </div>
            {canModify ? (
              <div className="sm:col-span-2">
                <button type="submit" className={buttonClasses('primary')}>
                  Save changes
                </button>
              </div>
            ) : null}
          </form>
        </section>

        <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
          <h2 className="text-navy text-lg font-semibold">Login activity</h2>
          {loginAttempts.length === 0 ? (
            <p className="text-muted mt-3 text-sm">No login attempts recorded yet.</p>
          ) : (
            <ul className="divide-border mt-3 divide-y text-xs">
              {loginAttempts.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`rounded-full px-2 py-0.5 font-semibold ${
                        a.succeeded
                          ? 'bg-status-ok-bg text-status-ok'
                          : 'bg-status-overdue-bg text-status-overdue'
                      }`}
                    >
                      {a.succeeded ? 'Succeeded' : 'Failed'}
                    </span>
                    <span className="text-navy font-mono">{a.ipAddress ?? 'Direct / local'}</span>
                  </div>
                  <span className="text-muted tabular-nums">
                    {formatDate(new Date(a.attemptedAt), timeZone)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
          <h2 className="text-navy text-lg font-semibold">Audit &amp; account activity</h2>
          {activity.length === 0 ? (
            <p className="text-muted mt-3 text-sm">No activity recorded for this account yet.</p>
          ) : (
            <ul className="divide-border mt-3 divide-y text-sm">
              {activity.map((item) => (
                <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span className="text-navy font-medium">{item.action}</span>
                  <span className="text-muted tabular-nums">
                    {formatDate(new Date(item.occurredAt), timeZone)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <aside className="flex flex-col gap-3">
        <div className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-6">
          <h2 className="text-navy text-lg font-semibold">Account actions</h2>
          {canModify ? (
            <>
              <button
                type="button"
                onClick={() =>
                  void runPostAction(
                    '/enforce-mfa',
                    user.mfaEnforcedByAdmin
                      ? 'remove mandatory MFA policy override'
                      : 'enforce mandatory MFA for this user',
                    user.mfaEnforcedByAdmin
                      ? 'Mandatory MFA override cleared.'
                      : 'Mandatory MFA enforced on next sign-in.',
                    'POST',
                    { enforced: !user.mfaEnforcedByAdmin },
                  )
                }
                className={buttonClasses('secondary')}
              >
                {user.mfaEnforcedByAdmin ? 'Clear MFA requirement' : 'Enforce mandatory MFA'}
              </button>
              <button
                type="button"
                onClick={() =>
                  void runPostAction(
                    '/revoke-sessions',
                    'revoke all sessions',
                    'Active sessions revoked.',
                  )
                }
                className={buttonClasses('secondary')}
              >
                Revoke sessions
              </button>
              <button
                type="button"
                onClick={() =>
                  void runPostAction(
                    '/reset-password',
                    'send a password reset',
                    'Password reset email queued.',
                  )
                }
                className={buttonClasses('secondary')}
              >
                Send password reset
              </button>
              {user.lockedUntil && new Date(user.lockedUntil) > new Date() ? (
                <button
                  type="button"
                  onClick={() =>
                    void runPostAction('/unlock', 'unlock this account', 'Account unlocked.')
                  }
                  className={buttonClasses('secondary')}
                >
                  Unlock account
                </button>
              ) : null}
              {user.status === 'ACTIVE' && actorId !== user.id ? (
                <button
                  type="button"
                  onClick={() =>
                    void runPostAction('/suspend', 'suspend this account', 'Account suspended.')
                  }
                  className={buttonClasses('destructive')}
                >
                  Suspend account
                </button>
              ) : null}
              {user.status === 'SUSPENDED' ? (
                <button
                  type="button"
                  onClick={() =>
                    void runPostAction(
                      '/activate',
                      'reactivate this account',
                      'Account reactivated.',
                    )
                  }
                  className={buttonClasses('primary')}
                >
                  Reactivate account
                </button>
              ) : null}
              {actorRole === 'SUPER_ADMIN' && actorId !== user.id ? (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className={buttonClasses('destructive')}
                >
                  Soft-delete account
                </button>
              ) : null}
            </>
          ) : (
            <p className="text-muted text-sm">
              No actions available for this account with your role.
            </p>
          )}
        </div>
      </aside>

      <ReauthDialog
        open={reauthAction !== null}
        actionLabel={reauthAction?.label ?? 'continue'}
        onVerified={async () => {
          if (reauthAction) await reauthAction.run();
        }}
        onCancel={() => setReauthAction(null)}
      />

      <ConfirmDialog
        open={confirmDelete}
        title="Soft-delete this account?"
        description="The account will be deactivated, all active sessions revoked, and its audit history preserved."
        confirmLabel="Soft-delete account"
        destructive
        onConfirm={() =>
          runPostAction('', 'soft-delete this account', 'Account soft-deleted.', 'DELETE')
        }
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
