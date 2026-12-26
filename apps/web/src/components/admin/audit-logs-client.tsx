'use client';

import { Download } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { Pagination } from '@/components/ui/pagination';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';
import type { AuditLogDto } from '@/server/audit-viewer-service';

interface AuditLogsClientProps {
  canExport: boolean;
  timeZone: string;
}

export function AuditLogsClient({ canExport, timeZone }: AuditLogsClientProps) {
  const [rows, setRows] = useState<AuditLogDto[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [action, setAction] = useState('');
  const [entityType, setEntityType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (action.trim()) qs.set('action', action.trim());
    if (entityType.trim()) qs.set('entityType', entityType.trim());
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);

    void apiRequest<{ data: AuditLogDto[]; meta: { total: number } }>(
      `/api/v1/audit-logs?${qs.toString()}`,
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
  }, [page, action, entityType, from, to]);

  async function triggerExport() {
    setError(null);
    const qs = new URLSearchParams();
    if (action.trim()) qs.set('action', action.trim());
    if (entityType.trim()) qs.set('entityType', entityType.trim());
    if (from) qs.set('from', from);
    if (to) qs.set('to', to);
    const res = await fetch(
      `/api/v1/audit-logs/export.csv${qs.toString() ? `?${qs.toString()}` : ''}`,
    );
    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as {
        error?: { code?: string; message?: string };
      } | null;
      if (payload?.error?.code === 'REAUTH_REQUIRED') {
        setReauthOpen(true);
        return;
      }
      setError(payload?.error?.message ?? 'Export failed.');
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'toolcare-audit-logs.csv';
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex flex-col gap-4">
      {canExport ? (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => void triggerExport()}
            className={buttonClasses('secondary')}
          >
            <Download size={16} aria-hidden="true" />
            Export CSV
          </button>
        </div>
      ) : null}

      <div className="border-border shadow-card grid gap-3 rounded-(--radius-card) border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4">
        <FormField id="audit-action" label="Action">
          <input
            id="audit-action"
            type="text"
            value={action}
            onChange={(e) => {
              setPage(1);
              setAction(e.target.value);
            }}
            placeholder="e.g. LOGIN_SUCCESS"
            className={inputClasses}
          />
        </FormField>
        <FormField id="audit-entity" label="Entity type">
          <input
            id="audit-entity"
            type="text"
            value={entityType}
            onChange={(e) => {
              setPage(1);
              setEntityType(e.target.value);
            }}
            placeholder="e.g. equipment"
            className={inputClasses}
          />
        </FormField>
        <FormField id="audit-from" label="From date">
          <input
            id="audit-from"
            type="date"
            value={from}
            onChange={(e) => {
              setPage(1);
              setFrom(e.target.value);
            }}
            className={inputClasses}
          />
        </FormField>
        <FormField id="audit-to" label="To date">
          <input
            id="audit-to"
            type="date"
            value={to}
            onChange={(e) => {
              setPage(1);
              setTo(e.target.value);
            }}
            className={inputClasses}
          />
        </FormField>
      </div>

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <div
        role="region"
        aria-label="Audit logs table"
        tabIndex={0}
        className="border-border max-h-[70vh] overflow-auto rounded-(--radius-card) border bg-white"
      >
        <table className="w-full border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr>
              <th
                scope="col"
                className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold whitespace-nowrap"
              >
                Date
              </th>
              <th
                scope="col"
                className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold whitespace-nowrap"
              >
                Actor
              </th>
              <th
                scope="col"
                className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold whitespace-nowrap"
              >
                Action
              </th>
              <th
                scope="col"
                className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold whitespace-nowrap"
              >
                Entity
              </th>
              <th
                scope="col"
                className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold whitespace-nowrap"
              >
                Details
              </th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-8 text-center">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-8 text-center">
                  No audit log rows match your filters.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr
                  key={row.id}
                  className="hover:bg-bg/50 align-top transition-colors duration-150"
                >
                  <td className="border-border text-navy border-b px-4 py-3 whitespace-nowrap tabular-nums">
                    {formatDate(new Date(row.occurredAt), timeZone)}
                  </td>
                  <td className="border-border text-navy border-b px-4 py-3">
                    {row.actorName ?? 'System'}
                  </td>
                  <td className="border-border text-navy border-b px-4 py-3 font-mono text-xs font-semibold">
                    {row.action}
                  </td>
                  <td className="border-border text-muted border-b px-4 py-3 text-xs">
                    {row.entityType}
                  </td>
                  <td className="border-border border-b px-4 py-3 text-xs">
                    {row.summary ? (
                      <button
                        type="button"
                        onClick={() => setExpandedId(expandedId === row.id ? null : row.id)}
                        className="text-royal-strong hover:underline"
                      >
                        {expandedId === row.id ? 'Hide JSON' : 'Show JSON'}
                      </button>
                    ) : (
                      '—'
                    )}
                    {expandedId === row.id && row.summary ? (
                      <pre className="bg-bg text-navy mt-2 max-w-md overflow-x-auto rounded p-2 text-[11px]">
                        {JSON.stringify(row.summary, null, 2)}
                      </pre>
                    ) : null}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} pageSize={25} total={total} onPageChange={setPage} />

      <ReauthDialog
        open={reauthOpen}
        actionLabel="export audit logs to CSV"
        onCancel={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          void triggerExport();
        }}
      />
    </div>
  );
}
