'use client';

import { LogOut, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { ROLE_LABELS } from '@/lib/role-labels';
import { apiRequest } from '@/lib/api-client';
import type { ActiveSessionDto } from '@/server/admin-security-service';

export function SessionsClient({
  initial,
  timeZone,
}: {
  initial: ActiveSessionDto[];
  timeZone: string;
}) {
  const [sessions, setSessions] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [target, setTarget] = useState<ActiveSessionDto | null>(null);
  const [reauthFor, setReauthFor] = useState<ActiveSessionDto | null>(null);

  async function reload() {
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: ActiveSessionDto[] }>('/api/v1/admin/sessions');
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setSessions(res.data.data);
  }

  async function revoke(s: ActiveSessionDto) {
    setBusy(true);
    setError(null);
    setMessage(null);
    const res = await apiRequest(`/api/v1/admin/sessions/${s.id}/revoke`, { method: 'POST' });
    setBusy(false);
    setTarget(null);
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthFor(s);
        return;
      }
      setError(res.error.message);
      return;
    }
    setReauthFor(null);
    setSessions((prev) => prev.filter((item) => item.id !== s.id));
    setMessage(`Revoked active session for ${s.fullName}.`);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted text-sm tabular-nums">
          {sessions.length.toLocaleString('en-US')} active session(s) across the platform.
        </p>
        <button
          type="button"
          disabled={busy}
          onClick={() => void reload()}
          className={buttonClasses('secondary')}
        >
          <RefreshCw size={14} aria-hidden="true" />
          Refresh
        </button>
      </div>

      {message ? (
        <p
          role="status"
          className="bg-status-ok-bg text-status-ok rounded-lg p-3 text-sm font-medium"
        >
          {message}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <div
        role="region"
        aria-label="Active sessions table"
        tabIndex={0}
        className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
      >
        <table className="w-full text-left text-xs">
          <thead className="border-border bg-bg text-muted border-b uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">User</th>
              <th className="px-4 py-3 font-medium">Role &amp; state</th>
              <th className="px-4 py-3 font-medium">Source IP</th>
              <th className="px-4 py-3 font-medium">Last activity</th>
              <th className="px-4 py-3 font-medium">Expires</th>
              <th className="px-4 py-3 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {sessions.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3">
                  <div className="text-navy font-medium">
                    {s.fullName}
                    {s.isCurrentSession ? (
                      <span className="bg-royal/10 text-royal-strong ms-2 rounded px-1.5 py-0.5 text-[10px] font-semibold">
                        Current
                      </span>
                    ) : null}
                  </div>
                  <div className="text-muted font-mono text-[11px]">
                    {s.username} · {s.email}
                  </div>
                </td>
                <td className="px-4 py-3">
                  <div className="text-navy font-medium">{ROLE_LABELS[s.role]}</div>
                  <div className="text-muted font-mono text-[11px]">{s.state}</div>
                </td>
                <td className="text-muted px-4 py-3 font-mono">{s.ipAddress ?? '—'}</td>
                <td className="text-navy px-4 py-3 whitespace-nowrap tabular-nums">
                  {formatDate(new Date(s.lastSeenAt), timeZone)}
                </td>
                <td className="text-muted px-4 py-3 whitespace-nowrap tabular-nums">
                  {formatDate(new Date(s.expiresAt), timeZone)}
                </td>
                <td className="px-4 py-3 text-right">
                  {!s.isCurrentSession ? (
                    <button
                      type="button"
                      onClick={() => setTarget(s)}
                      className={buttonClasses('destructive')}
                    >
                      <LogOut size={14} aria-hidden="true" />
                      Revoke
                    </button>
                  ) : (
                    <span className="text-muted">Active session</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={target !== null}
        title="Revoke session?"
        description={
          target
            ? `Immediately terminate ${target.fullName}'s session from ${target.ipAddress ?? 'unknown IP'}.`
            : ''
        }
        confirmLabel="Revoke session"
        destructive
        busy={busy}
        onCancel={() => setTarget(null)}
        onConfirm={() => {
          if (target) void revoke(target);
        }}
      />

      <ReauthDialog
        open={reauthFor !== null}
        actionLabel={reauthFor ? `revoke session for ${reauthFor.fullName}` : 'revoke session'}
        onVerified={async () => {
          if (reauthFor) await revoke(reauthFor);
        }}
        onCancel={() => setReauthFor(null)}
      />
    </div>
  );
}
