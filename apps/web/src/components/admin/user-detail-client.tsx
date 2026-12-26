'use client';

import { useState } from 'react';
import { ROLES, ROLE_LABELS, type RoleName } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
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
  lockedUntil: string | null;
}

interface ActivityRow {
  id: string;
  occurredAt: string;
  action: string;
  entityType: string;
  entityId: string | null;
}

interface UserDetailClientProps {
  initialUser: UserDetail;
  actorId: string;
  actorRole: RoleName;
  departments: readonly { id: string; name: string }[];
  activity: readonly ActivityRow[];
}

export function UserDetailClient({
  initialUser,
  actorId,
  actorRole,
  departments,
  activity,
}: UserDetailClientProps) {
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
  ) {
    setMessage(null);
    const res = await apiRequest<{ data?: UserDetail }>(`/api/v1/admin/users/${user.id}${path}`, {
      method,
    });
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthAction({
          label,
          run: () => runPostAction(path, label, successText, method),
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
            <div className="flex flex-col justify-end text-sm">
              <span className="text-muted">Status: {user.status}</span>
              <span className="text-muted">MFA: {user.mfaEnabled ? 'Enabled' : 'Not enabled'}</span>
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
          <h2 className="text-navy text-lg font-semibold">Recent activity</h2>
          {activity.length === 0 ? (
            <p className="text-muted mt-3 text-sm">No activity recorded for this account yet.</p>
          ) : (
            <ul className="divide-border mt-3 divide-y text-sm">
              {activity.map((item) => (
                <li key={item.id} className="flex flex-wrap justify-between gap-2 py-2.5">
                  <span className="text-navy font-medium">{item.action}</span>
                  <span className="text-muted tabular-nums">
                    {new Date(item.occurredAt).toISOString().slice(0, 16).replace('T', ' ')} UTC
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
