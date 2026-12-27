'use client';

import { RefreshCw, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { inputClasses, selectClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';
import type { AdminSecurityOverviewDto } from '@/server/admin-security-service';

const SECURITY_ACTION_FILTER_OPTIONS = [
  '',
  'LOGIN_SUCCESS',
  'LOGIN_FAILURE',
  'CREDENTIAL_STUFFING_DETECTED',
  'ACCOUNT_LOCKED',
  'MFA_ENABLED',
  'MFA_DISABLED',
  'MFA_FAILED',
  'MFA_POLICY_UPDATED',
  'MFA_RATE_LIMITED_SESSION_REVOKED',
  'PASSWORD_CHANGED',
  'ACCESS_DENIED',
  'SESSION_REVOKED_BY_ADMIN',
  'ROLE_CHANGED',
  'USER_CREATED',
] as const;

export function SecurityMonitoringClient({
  initial,
  timeZone,
}: {
  initial: AdminSecurityOverviewDto;
  timeZone: string;
}) {
  const [data, setData] = useState(initial);
  const [actionFilter, setActionFilter] = useState('');
  const [failedOnly, setFailedOnly] = useState(false);
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function refresh(nextAction = actionFilter, nextFailed = failedOnly) {
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (nextAction) params.set('action', nextAction);
    if (nextFailed) params.set('failedOnly', 'true');
    const res = await apiRequest<{ data: AdminSecurityOverviewDto }>(
      `/api/v1/admin/security-events?${params.toString()}`,
    );
    setLoading(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setData(res.data.data);
  }

  const q = searchText.trim().toLowerCase();
  const filteredEvents = data.recentSecurityEvents.filter((ev) => {
    if (!q) return true;
    return (
      ev.action.toLowerCase().includes(q) ||
      (ev.actorName ?? '').toLowerCase().includes(q) ||
      (ev.ipAddress ?? '').toLowerCase().includes(q) ||
      ev.entityType.toLowerCase().includes(q)
    );
  });

  const m = data.metrics24h;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Successful logins (24h)</p>
          <p className="text-status-ok mt-1 text-2xl font-semibold tabular-nums">
            {m.successfulLogins.toLocaleString('en-US')}
          </p>
        </div>
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Failed logins (24h)</p>
          <p className="text-status-due mt-1 text-2xl font-semibold tabular-nums">
            {m.failedLogins.toLocaleString('en-US')}
          </p>
        </div>
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">MFA failures / rate blocks (24h)</p>
          <p className="text-status-overdue mt-1 text-2xl font-semibold tabular-nums">
            {(m.mfaFailures + m.credentialStuffingAlerts).toLocaleString('en-US')}
          </p>
        </div>
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Access denied events (24h)</p>
          <p className="text-navy mt-1 text-2xl font-semibold tabular-nums">
            {m.accessDenied.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {data.suspiciousIps.length > 0 ? (
        <section className="border-status-overdue/30 bg-status-overdue-bg/40 rounded-(--radius-card) border p-4">
          <div className="text-status-overdue mb-2 flex items-center gap-2 text-sm font-semibold">
            <ShieldAlert size={16} aria-hidden="true" />
            Suspicious IP authentication patterns (last 24h)
          </div>
          <div
            role="region"
            aria-label="Suspicious IP patterns table"
            tabIndex={0}
            className="focus-visible:outline-royal overflow-x-auto focus-visible:outline-2"
          >
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="text-muted border-b border-current/15">
                  <th className="py-2 pr-4 font-medium">IP address</th>
                  <th className="py-2 pr-4 font-medium">Failed attempts</th>
                  <th className="py-2 pr-4 font-medium">Distinct accounts</th>
                  <th className="py-2 font-medium">Latest attempt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-current/10">
                {data.suspiciousIps.map((row) => (
                  <tr key={row.ipAddress}>
                    <td className="text-navy py-2 pr-4 font-mono font-semibold">{row.ipAddress}</td>
                    <td className="text-status-overdue py-2 pr-4 font-semibold tabular-nums">
                      {row.failedCount}
                    </td>
                    <td className="text-navy py-2 pr-4 tabular-nums">{row.distinctAccounts}</td>
                    <td className="text-muted py-2">
                      {formatDate(new Date(row.latestAttemptAt), timeZone)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      <section className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-navy text-base font-semibold">Security &amp; MFA event stream</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="search"
              aria-label="Search security events"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search actor, IP, or action…"
              className={`${inputClasses} w-52`}
            />
            <select
              aria-label="Filter by security event action"
              value={actionFilter}
              onChange={(e) => {
                const v = e.target.value;
                setActionFilter(v);
                void refresh(v, failedOnly);
              }}
              className={`${selectClasses} w-56`}
            >
              <option value="">All security actions</option>
              {SECURITY_ACTION_FILTER_OPTIONS.filter(Boolean).map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={loading}
              onClick={() => void refresh()}
              className={buttonClasses('secondary')}
            >
              <RefreshCw size={14} aria-hidden="true" />
              Refresh
            </button>
          </div>
        </div>

        {error ? (
          <p role="alert" className="text-status-overdue text-sm font-medium">
            {error}
          </p>
        ) : null}

        <div
          role="region"
          aria-label="Security event stream table"
          tabIndex={0}
          className="focus-visible:outline-royal overflow-x-auto focus-visible:outline-2"
        >
          <table className="w-full text-left text-xs">
            <thead className="border-border bg-bg text-muted border-b uppercase">
              <tr>
                <th className="px-3 py-2.5 font-medium">Occurred</th>
                <th className="px-3 py-2.5 font-medium">Event</th>
                <th className="px-3 py-2.5 font-medium">Actor</th>
                <th className="px-3 py-2.5 font-medium">Entity</th>
                <th className="px-3 py-2.5 font-medium">Source IP</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {filteredEvents.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted px-3 py-8 text-center">
                    No matching security events recorded.
                  </td>
                </tr>
              ) : (
                filteredEvents.map((ev) => (
                  <tr key={ev.id}>
                    <td className="text-muted px-3 py-2.5 whitespace-nowrap tabular-nums">
                      {formatDate(new Date(ev.occurredAt), timeZone)}
                    </td>
                    <td className="text-navy px-3 py-2.5 font-mono font-semibold">{ev.action}</td>
                    <td className="text-navy px-3 py-2.5">
                      {ev.actorName ?? 'System / Anonymous'}
                    </td>
                    <td className="text-muted px-3 py-2.5 font-mono">
                      {ev.entityType}
                      {ev.entityId ? ` (${ev.entityId.slice(0, 8)}…)` : ''}
                    </td>
                    <td className="text-muted px-3 py-2.5 font-mono">{ev.ipAddress ?? '—'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5">
        <div className="flex items-center justify-between">
          <h2 className="text-navy text-base font-semibold">Recent login attempt log</h2>
          <label className="text-navy flex items-center gap-2 text-xs font-medium">
            <input
              type="checkbox"
              checked={failedOnly}
              onChange={(e) => {
                const next = e.target.checked;
                setFailedOnly(next);
                void refresh(actionFilter, next);
              }}
              className="size-4 accent-royal"
            />
            Failed attempts only
          </label>
        </div>

        <div
          role="region"
          aria-label="Recent login attempts table"
          tabIndex={0}
          className="focus-visible:outline-royal overflow-x-auto focus-visible:outline-2"
        >
          <table className="w-full text-left text-xs">
            <thead className="border-border bg-bg text-muted border-b uppercase">
              <tr>
                <th className="px-3 py-2.5 font-medium">Time</th>
                <th className="px-3 py-2.5 font-medium">Identifier</th>
                <th className="px-3 py-2.5 font-medium">Outcome</th>
                <th className="px-3 py-2.5 font-medium">IP address</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {data.recentLoginAttempts.map((a) => (
                <tr key={a.id}>
                  <td className="text-muted px-3 py-2 whitespace-nowrap tabular-nums">
                    {formatDate(new Date(a.attemptedAt), timeZone)}
                  </td>
                  <td className="text-navy px-3 py-2 font-mono">{a.usernameOrEmail}</td>
                  <td className="px-3 py-2">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                        a.succeeded
                          ? 'bg-status-ok-bg text-status-ok'
                          : 'bg-status-overdue-bg text-status-overdue'
                      }`}
                    >
                      {a.succeeded ? 'Succeeded' : 'Failed'}
                    </span>
                  </td>
                  <td className="text-muted px-3 py-2 font-mono">{a.ipAddress ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
