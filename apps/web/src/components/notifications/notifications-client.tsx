'use client';

import { Bell, Check, Send } from 'lucide-react';
import { useEffect, useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { apiRequest } from '@/lib/api-client';
import type { NotificationDto } from '@/server/notifications-service';

interface NotificationsClientProps {
  canSendTest: boolean;
  showFailedPanel: boolean;
  timeZone: string;
}

export function NotificationsClient({
  canSendTest,
  showFailedPanel,
  timeZone,
}: NotificationsClientProps) {
  const [rows, setRows] = useState<NotificationDto[]>([]);
  const [failed, setFailed] = useState<(NotificationDto & { recipientEmail: string })[]>([]);
  const [loading, setLoading] = useState(true);
  const [sendingTest, setSendingTest] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<{
      data: NotificationDto[];
      failedDeliveries: (NotificationDto & { recipientEmail: string })[];
    }>('/api/v1/notifications').then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setRows(res.data.data);
      setFailed(res.data.failedDeliveries);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  async function markRead(id: string) {
    const res = await apiRequest(`/api/v1/notifications/${id}/read`, { method: 'POST' });
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setReloadTick((t) => t + 1);
  }

  async function sendTest() {
    setSendingTest(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest('/api/v1/notifications/test', { method: 'POST' });
    setSendingTest(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice('Test email submitted to your account address.');
  }

  return (
    <div className="flex flex-col gap-6">
      {canSendTest ? (
        <div className="flex justify-end">
          <button
            type="button"
            disabled={sendingTest}
            onClick={() => void sendTest()}
            className={buttonClasses('secondary')}
          >
            <Send size={15} aria-hidden="true" />
            {sendingTest ? 'Sending…' : 'Send test email to me'}
          </button>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-status-available text-sm font-medium">
          {notice}
        </p>
      ) : null}

      <section className="border-border rounded-(--radius-card) border bg-white p-6">
        <h2 className="text-navy mb-4 flex items-center gap-2 text-base font-semibold">
          <Bell size={16} aria-hidden="true" />
          Your notifications
        </h2>
        {loading ? (
          <div className="flex flex-col gap-3 py-4" aria-hidden="true">
            <div className="bg-bg h-4 w-2/3 rounded" />
            <div className="bg-bg h-4 w-1/2 rounded" />
          </div>
        ) : rows.length === 0 ? (
          <div className="flex flex-col items-center gap-2 py-8 text-center">
            <div className="bg-bg text-muted border-border flex size-10 items-center justify-center rounded-full border">
              <Bell size={18} aria-hidden="true" />
            </div>
            <p className="text-navy text-sm font-medium">You are all caught up</p>
            <p className="text-muted text-sm">
              Calibration reminders and alert notices assigned to you will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-border divide-y text-sm">
            {rows.map((n) => (
              <li key={n.id} className="flex flex-wrap items-start justify-between gap-3 py-3">
                <div className="flex-1">
                  <div className={n.readAt ? 'text-muted font-medium' : 'text-navy font-semibold'}>
                    {n.title}
                  </div>
                  <p className="text-muted mt-0.5 text-xs">{n.body}</p>
                  <span className="text-muted mt-1 block text-xs">
                    {formatDate(new Date(n.createdAt), timeZone)} · {n.channel} · {n.deliveryStatus}
                  </span>
                </div>
                {!n.readAt ? (
                  <button
                    type="button"
                    onClick={() => void markRead(n.id)}
                    className={buttonClasses('secondary')}
                  >
                    <Check size={14} aria-hidden="true" />
                    Mark read
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      {showFailedPanel ? (
        <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-5">
          <h2 className="text-navy mb-3 text-base font-semibold">Failed email deliveries</h2>
          {failed.length === 0 ? (
            <p className="text-muted py-4 text-sm">No failed notification deliveries.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
                  <tr>
                    <th className="px-3 py-2 font-medium">Recipient</th>
                    <th className="px-3 py-2 font-medium">Title</th>
                    <th className="px-3 py-2 font-medium">Retries</th>
                    <th className="px-3 py-2 font-medium">Last error</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {failed.map((f) => (
                    <tr key={f.id}>
                      <td className="text-navy px-3 py-2">{f.recipientEmail}</td>
                      <td className="text-navy px-3 py-2">{f.title}</td>
                      <td className="text-navy px-3 py-2 tabular-nums">{f.retryCount}</td>
                      <td className="text-status-overdue px-3 py-2 text-xs">
                        {f.lastError ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
