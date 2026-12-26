'use client';

import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Gauge,
  Percent,
  Table as TableIcon,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatCalendarDate, formatDate, type EquipmentStatus } from '@toolcare/domain';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import type { DashboardSummaryDto, DistributionStatus } from '@/server/dashboard-service';

interface TrendPoint {
  month: string;
  pass: number;
  fail: number;
  conditional: number;
}

interface DashboardClientProps {
  summary: DashboardSummaryDto;
  trends: readonly TrendPoint[];
  timeZone: string;
  showAdminBanner: boolean;
}

const STATUS_COLORS: Readonly<Record<DistributionStatus, string>> = {
  AVAILABLE: '#0f7b4b',
  RESTRICTED: '#d97706',
  CALIBRATION_DUE: '#8a5a00',
  OVERDUE: '#b42318',
  UNDER_MAINTENANCE: '#3b4a6b',
  OUT_OF_SERVICE: '#7a1f1f',
};

const STATUS_LABELS: Readonly<Record<DistributionStatus, string>> = {
  AVAILABLE: 'Available',
  RESTRICTED: 'Restricted use',
  CALIBRATION_DUE: 'Calibration due',
  OVERDUE: 'Overdue',
  UNDER_MAINTENANCE: 'Under maintenance',
  OUT_OF_SERVICE: 'Out of service',
};

export function DashboardClient({
  summary,
  trends,
  timeZone,
  showAdminBanner,
}: DashboardClientProps) {
  const [showTrendTable, setShowTrendTable] = useState(false);

  const isEmpty = summary.totalEquipment === 0;
  const complianceDisplay =
    summary.compliancePct === null ? 'n/a' : `${summary.compliancePct.toFixed(1)}%`;

  const kpis = [
    {
      label: 'Total equipment',
      value: String(summary.totalEquipment),
      icon: Gauge,
      tone: 'text-navy',
      bg: 'bg-bg',
    },
    {
      label: 'Available',
      value: String(summary.availableCount),
      icon: CheckCircle2,
      tone: 'text-status-available',
      bg: 'bg-status-available-bg',
    },
    {
      label: 'Restricted use',
      value: String(summary.restrictedCount),
      icon: AlertTriangle,
      tone: 'text-status-due',
      bg: 'bg-status-due-bg',
    },
    {
      label: `Calibration due soon (${summary.calibrationDueWindowDays} days)`,
      value: String(summary.dueSoonCount),
      icon: Clock,
      tone: 'text-status-due',
      bg: 'bg-status-due-bg',
    },
    {
      label: 'Overdue',
      value: String(summary.overdueCount),
      icon: AlertOctagon,
      tone: 'text-status-overdue',
      bg: 'bg-status-overdue-bg',
    },
    {
      label: 'Under maintenance',
      value: String(summary.underMaintenanceCount),
      icon: Wrench,
      tone: 'text-status-maintenance',
      bg: 'bg-status-maintenance-bg',
    },
    {
      label: 'Out of service',
      value: String(summary.outOfServiceCount),
      icon: Ban,
      tone: 'text-status-out',
      bg: 'bg-status-out-bg',
    },
    {
      label: 'In-schedule rate',
      value: complianceDisplay,
      icon: Percent,
      tone: 'text-royal-strong',
      bg: 'bg-bg',
    },
  ];

  // Donut segments computed cleanly from database counts.
  const totalForDonut = summary.statusDistribution.reduce((acc, s) => acc + s.count, 0);
  const radius = 52;
  const circumference = 2 * Math.PI * radius;
  const { segments } = summary.statusDistribution
    .filter((s) => s.count > 0 && totalForDonut > 0)
    .reduce<{
      offsetAcc: number;
      segments: ((typeof summary.statusDistribution)[number] & {
        length: number;
        offset: number;
      })[];
    }>(
      (acc, s) => {
        const length = (s.count / totalForDonut) * circumference;
        return {
          offsetAcc: acc.offsetAcc + length,
          segments: [...acc.segments, { ...s, length, offset: -acc.offsetAcc }],
        };
      },
      { offsetAcc: 0, segments: [] },
    );

  const maxTrendTotal = Math.max(1, ...trends.map((t) => t.pass + t.fail + t.conditional));
  const hasTrends = trends.some((t) => t.pass + t.fail + t.conditional > 0);

  return (
    <div className="flex flex-col gap-6">
      {showAdminBanner && summary.failedNotificationCount > 0 ? (
        <div
          role="alert"
          className="bg-status-overdue-bg text-status-overdue flex items-center justify-between gap-3 rounded-(--radius-card) border border-current/20 px-4 py-3 text-sm font-medium"
        >
          <span>
            {summary.failedNotificationCount} failed email notification delivery attempt(s) need
            attention.
          </span>
          <Link href="/notifications" className="underline whitespace-nowrap">
            View notifications
          </Link>
        </div>
      ) : null}

      <section aria-label="Key indicators" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <div
              key={kpi.label}
              className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-muted text-xs font-medium leading-snug">{kpi.label}</span>
                <span
                  className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${kpi.bg} ${kpi.tone}`}
                >
                  <Icon size={16} aria-hidden="true" />
                </span>
              </div>
              <span className="text-navy text-2xl font-semibold tabular-nums">{kpi.value}</span>
            </div>
          );
        })}
      </section>

      {isEmpty ? (
        <EmptyState
          icon={Gauge}
          title="No equipment registered yet"
          description="Add your first measuring instrument to track calibration schedules, certificates, maintenance and live status figures."
        />
      ) : (
        <div className="grid gap-6 lg:grid-cols-2">
          {/* Status distribution donut */}
          <section className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
            <h2 className="text-navy text-base font-semibold">Equipment status distribution</h2>
            <div className="flex flex-wrap items-center gap-6">
              <svg
                width="140"
                height="140"
                viewBox="0 0 140 140"
                role="img"
                aria-label="Equipment status distribution chart"
              >
                <circle cx="70" cy="70" r={radius} fill="none" stroke="#e8ecf2" strokeWidth="18" />
                {segments.map((seg) => (
                  <circle
                    key={seg.status}
                    cx="70"
                    cy="70"
                    r={radius}
                    fill="none"
                    stroke={STATUS_COLORS[seg.status]}
                    strokeWidth="18"
                    strokeDasharray={`${seg.length} ${circumference}`}
                    strokeDashoffset={seg.offset}
                    transform="rotate(-90 70 70)"
                  />
                ))}
                <text x="70" y="75" textAnchor="middle" className="fill-navy text-lg font-semibold">
                  {totalForDonut}
                </text>
              </svg>
              <ul className="flex flex-1 flex-col gap-2 text-sm">
                {summary.statusDistribution.map((s) => (
                  <li key={s.status} className="flex items-center justify-between gap-2">
                    <span className="text-navy flex items-center gap-2">
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: STATUS_COLORS[s.status] }}
                        aria-hidden="true"
                      />
                      {STATUS_LABELS[s.status]}
                    </span>
                    <span className="text-navy font-semibold tabular-nums">{s.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          </section>

          {/* Calibration trend */}
          <section className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-navy text-base font-semibold">Calibration results (12 months)</h2>
              <button
                type="button"
                onClick={() => setShowTrendTable((v) => !v)}
                className="text-royal-strong inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
              >
                <TableIcon size={14} aria-hidden="true" />
                {showTrendTable ? 'Show chart' : 'View as table'}
              </button>
            </div>
            {!hasTrends ? (
              <p className="text-muted py-10 text-center text-sm">
                No calibration records recorded in this period.
              </p>
            ) : showTrendTable ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-border text-muted border-b">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Month</th>
                      <th className="py-2 pr-3 font-medium">Pass</th>
                      <th className="py-2 pr-3 font-medium">Conditional</th>
                      <th className="py-2 font-medium">Fail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {trends.map((t) => (
                      <tr key={t.month}>
                        <td className="text-navy py-1.5 pr-3 font-mono">{t.month}</td>
                        <td className="text-navy py-1.5 pr-3 tabular-nums">{t.pass}</td>
                        <td className="text-navy py-1.5 pr-3 tabular-nums">{t.conditional}</td>
                        <td className="text-navy py-1.5 tabular-nums">{t.fail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <div
                className="flex h-36 items-end gap-1.5 pt-4"
                aria-label="Monthly calibration chart"
              >
                {trends.map((t) => {
                  const total = t.pass + t.fail + t.conditional;
                  const pct = (total / maxTrendTotal) * 100;
                  return (
                    <div
                      key={t.month}
                      className="flex flex-1 flex-col items-center gap-1"
                      title={`${t.month}: ${t.pass} pass, ${t.conditional} conditional, ${t.fail} fail`}
                    >
                      <div className="flex h-24 w-full flex-col justify-end overflow-hidden rounded-t bg-bg">
                        {total > 0 ? (
                          <div className="flex w-full flex-col" style={{ height: `${pct}%` }}>
                            {t.fail > 0 ? (
                              <div
                                className="bg-status-overdue w-full"
                                style={{ flexGrow: t.fail }}
                              />
                            ) : null}
                            {t.conditional > 0 ? (
                              <div
                                className="bg-status-due w-full"
                                style={{ flexGrow: t.conditional }}
                              />
                            ) : null}
                            {t.pass > 0 ? (
                              <div
                                className="bg-status-available w-full"
                                style={{ flexGrow: t.pass }}
                              />
                            ) : null}
                          </div>
                        ) : null}
                      </div>
                      <span className="text-muted text-[10px]">{t.month.slice(5)}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}

      {!isEmpty ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-navy text-base font-semibold">Upcoming & overdue calibrations</h2>
              <Link
                href="/calibrations/due"
                className="text-royal-strong text-xs font-medium hover:underline"
              >
                View all
              </Link>
            </div>
            {summary.upcomingDue.length === 0 ? (
              <p className="text-muted py-6 text-center text-sm">
                Nothing overdue or due within {summary.calibrationDueWindowDays} days.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-border text-muted border-b text-xs uppercase">
                    <tr>
                      <th className="py-2 pr-3 font-medium">Instrument</th>
                      <th className="py-2 pr-3 font-medium">Due</th>
                      <th className="py-2 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {summary.upcomingDue.slice(0, 10).map((item) => (
                      <tr key={item.id}>
                        <td className="py-2 pr-3">
                          <Link
                            href={`/equipment/${item.id}`}
                            className="text-royal-strong font-medium hover:underline"
                          >
                            {item.equipmentCode}
                          </Link>
                          <div className="text-muted text-xs">{item.name}</div>
                        </td>
                        <td className="text-navy py-2 pr-3 whitespace-nowrap">
                          {formatCalendarDate(item.nextDueDate)}
                        </td>
                        <td className="py-2">
                          <StatusBadge status={item.status} restricted={item.restrictedUse} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5">
            <h2 className="text-navy text-base font-semibold">Recent activity</h2>
            {summary.recentActivity.length === 0 ? (
              <p className="text-muted py-6 text-center text-sm">No recent activity recorded.</p>
            ) : (
              <ul className="divide-border divide-y text-sm">
                {summary.recentActivity.map((act) => (
                  <li key={act.id} className="flex items-center justify-between gap-3 py-2.5">
                    <div>
                      <span className="text-navy font-medium">{act.action.replace(/_/g, ' ')}</span>
                      <span className="text-muted block text-xs">
                        {act.actorName} · {act.entityType.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <span className="text-muted text-xs whitespace-nowrap">
                      {formatDate(new Date(act.occurredAt), timeZone)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      ) : null}
    </div>
  );
}
