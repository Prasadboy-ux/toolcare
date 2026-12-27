'use client';

import clsx from 'clsx';
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronRight,
  Clock,
  Gauge,
  Percent,
  Plus,
  Table as TableIcon,
  Wrench,
} from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { formatCalendarDate, formatDate } from '@toolcare/domain';
import {
  DepartmentSummaryTable,
  type DepartmentSummaryRow,
} from '@/components/reports/department-summary-table';
import { buttonClasses } from '@/components/ui/button';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusBadge } from '@/components/ui/status-badge';
import { apiRequest } from '@/lib/api-client';
import type { DashboardSummaryDto, DistributionStatus } from '@/server/dashboard-service';

interface TrendPoint {
  month: string;
  pass: number;
  fail: number;
  conditional: number;
}

interface DashboardClientProps {
  summary: DashboardSummaryDto;
  initialTrends: readonly TrendPoint[];
  departments: readonly DepartmentSummaryRow[];
  timeZone: string;
  showAdminBanner: boolean;
  canCreateEquipment: boolean;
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

const MONTH_RANGES = [6, 12, 24] as const;

export function DashboardClient({
  summary,
  initialTrends,
  departments,
  timeZone,
  showAdminBanner,
  canCreateEquipment,
}: DashboardClientProps) {
  const [trends, setTrends] = useState<readonly TrendPoint[]>(initialTrends);
  const [trendMonths, setTrendMonths] = useState<6 | 12 | 24>(12);
  const [loadingTrends, setLoadingTrends] = useState(false);
  const [trendError, setTrendError] = useState<string | null>(null);
  const [showTrendTable, setShowTrendTable] = useState(false);
  const [showDistTable, setShowDistTable] = useState(false);
  const [activeSlice, setActiveSlice] = useState<DistributionStatus | null>(null);
  const [activeMonth, setActiveMonth] = useState<string | null>(null);

  const isEmpty = summary.totalEquipment === 0;
  const complianceDisplay =
    summary.compliancePct === null ? 'n/a' : `${summary.compliancePct.toFixed(1)}%`;

  async function selectTrendRange(months: 6 | 12 | 24) {
    if (months === trendMonths) return;
    setTrendMonths(months);
    setLoadingTrends(true);
    setTrendError(null);
    setActiveMonth(null);
    const res = await apiRequest<{ data: TrendPoint[] }>(
      `/api/v1/dashboard/trends?months=${months}`,
    );
    setLoadingTrends(false);
    if (!res.ok) {
      setTrendError(res.error.message);
      return;
    }
    setTrends(res.data.data);
  }

  const kpis = [
    {
      label: 'Total equipment',
      value: summary.totalEquipment.toLocaleString('en-US'),
      href: '/equipment',
      icon: Gauge,
      tone: 'text-navy',
      bg: 'bg-bg',
    },
    {
      label: 'Available',
      value: summary.availableCount.toLocaleString('en-US'),
      href: '/equipment?status=AVAILABLE&restrictedOnly=false',
      icon: CheckCircle2,
      tone: 'text-status-available',
      bg: 'bg-status-available-bg',
    },
    {
      label: 'Restricted use',
      value: summary.restrictedCount.toLocaleString('en-US'),
      href: '/equipment?restrictedOnly=true',
      icon: AlertTriangle,
      tone: 'text-status-due',
      bg: 'bg-status-due-bg',
    },
    {
      label: `Due soon (${summary.calibrationDueWindowDays} days)`,
      value: summary.dueSoonCount.toLocaleString('en-US'),
      href: '/equipment?status=CALIBRATION_DUE',
      icon: Clock,
      tone: 'text-status-due',
      bg: 'bg-status-due-bg',
    },
    {
      label: 'Overdue',
      value: summary.overdueCount.toLocaleString('en-US'),
      href: '/equipment?status=OVERDUE',
      icon: AlertOctagon,
      tone: 'text-status-overdue',
      bg: 'bg-status-overdue-bg',
    },
    {
      label: 'Under maintenance',
      value: summary.underMaintenanceCount.toLocaleString('en-US'),
      href: '/equipment?status=UNDER_MAINTENANCE',
      icon: Wrench,
      tone: 'text-status-maintenance',
      bg: 'bg-status-maintenance-bg',
    },
    {
      label: 'Out of service',
      value: summary.outOfServiceCount.toLocaleString('en-US'),
      href: '/equipment?status=OUT_OF_SERVICE',
      icon: Ban,
      tone: 'text-status-out',
      bg: 'bg-status-out-bg',
    },
    {
      label: 'In-schedule rate',
      value: complianceDisplay,
      href: '/calibrations/due',
      icon: Percent,
      tone: 'text-royal-strong',
      bg: 'bg-bg',
    },
  ];

  // Donut segments computed cleanly via pure reduce (zero render-time mutation).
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

  const focusedSlice = activeSlice
    ? summary.statusDistribution.find((s) => s.status === activeSlice)
    : null;

  const maxTrendTotal = Math.max(1, ...trends.map((t) => t.pass + t.fail + t.conditional));
  const hasTrends = trends.some((t) => t.pass + t.fail + t.conditional > 0);
  const focusedMonthData = activeMonth ? trends.find((t) => t.month === activeMonth) : null;

  return (
    <div className="flex flex-col gap-6">
      {showAdminBanner && summary.failedNotificationCount > 0 ? (
        <div
          role="alert"
          className="bg-status-overdue-bg text-status-overdue flex flex-wrap items-center justify-between gap-3 rounded-(--radius-card) border border-current/20 px-4 py-3 text-sm font-medium"
        >
          <span>
            {summary.failedNotificationCount} failed email notification delivery attempt(s) need
            attention.
          </span>
          <Link href="/notifications" className="whitespace-nowrap underline">
            View notifications
          </Link>
        </div>
      ) : null}

      {/* Row 1: Clickable KPI cards linking to filtered views */}
      <section aria-label="Key indicators" className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {kpis.map((kpi) => {
          const Icon = kpi.icon;
          return (
            <Link
              key={kpi.label}
              href={kpi.href}
              className="group border-border hover:border-royal/60 flex flex-col gap-3 rounded-(--radius-card) border bg-white p-4 transition-colors duration-150 ease-out"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted text-xs leading-snug font-medium">{kpi.label}</span>
                <span
                  className={`inline-flex size-8 shrink-0 items-center justify-center rounded-lg ${kpi.bg} ${kpi.tone}`}
                >
                  <Icon size={16} aria-hidden="true" />
                </span>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-navy text-2xl font-semibold tabular-nums">{kpi.value}</span>
                <ChevronRight
                  size={16}
                  aria-hidden="true"
                  className="text-muted group-hover:text-royal-strong shrink-0 opacity-60 transition-colors duration-150 group-hover:opacity-100"
                />
              </div>
            </Link>
          );
        })}
      </section>

      {isEmpty ? (
        <EmptyState
          icon={Gauge}
          title="No equipment registered yet"
          description="Add your first measuring instrument to track calibration schedules, certificates, maintenance and live status figures."
          action={
            canCreateEquipment ? (
              <Link href="/equipment/new" className={buttonClasses('primary')}>
                <Plus size={16} aria-hidden="true" />
                Add equipment
              </Link>
            ) : undefined
          }
        />
      ) : (
        <>
          {/* Row 2: Upcoming schedule (left, 60%) + Recent activity (right, 40%) */}
          <div className="grid gap-6 lg:grid-cols-5">
            <section className="border-border flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5 lg:col-span-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-navy text-base font-semibold">
                  Upcoming &amp; overdue calibrations
                </h2>
                <Link
                  href="/calibrations/due"
                  className="text-royal-strong text-xs font-medium whitespace-nowrap hover:underline"
                >
                  View all
                </Link>
              </div>
              {summary.upcomingDue.length === 0 ? (
                <p className="text-muted py-8 text-center text-sm">
                  Nothing overdue or due within {summary.calibrationDueWindowDays} days.
                </p>
              ) : (
                <div
                  role="region"
                  aria-label="Upcoming and overdue calibrations"
                  tabIndex={0}
                  className="max-h-72 overflow-auto"
                >
                  <table className="w-full border-separate border-spacing-0 text-left text-sm">
                    <thead>
                      <tr>
                        <th
                          scope="col"
                          className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-3 py-2 text-xs font-semibold"
                        >
                          Instrument
                        </th>
                        <th
                          scope="col"
                          className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-3 py-2 text-xs font-semibold"
                        >
                          Due date
                        </th>
                        <th
                          scope="col"
                          className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-3 py-2 text-xs font-semibold"
                        >
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.upcomingDue.slice(0, 10).map((item) => (
                        <tr key={item.id} className="hover:bg-bg/50 transition-colors duration-150">
                          <td className="border-border border-b px-3 py-2.5">
                            <Link
                              href={`/equipment/${item.id}`}
                              className="text-royal-strong font-mono text-xs font-semibold hover:underline"
                            >
                              {item.equipmentCode}
                            </Link>
                            <div className="text-muted text-xs">{item.name}</div>
                          </td>
                          <td className="border-border text-navy border-b px-3 py-2.5 whitespace-nowrap tabular-nums">
                            {formatCalendarDate(item.nextDueDate)}
                          </td>
                          <td className="border-border border-b px-3 py-2.5">
                            <StatusBadge status={item.status} restricted={item.restrictedUse} />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="border-border flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5 lg:col-span-2">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-navy text-base font-semibold">
                  {showAdminBanner ? 'Recent activity' : 'Recent changes'}
                </h2>
                {showAdminBanner ? (
                  <Link
                    href="/admin/audit-logs"
                    className="text-royal-strong text-xs font-medium whitespace-nowrap hover:underline"
                  >
                    Audit log
                  </Link>
                ) : null}
              </div>
              {summary.recentActivity.length === 0 ? (
                <p className="text-muted py-8 text-center text-sm">No recent activity recorded.</p>
              ) : (
                <div
                  role="region"
                  aria-label="Recent activity feed"
                  tabIndex={0}
                  className="max-h-72 overflow-auto"
                >
                  <ul className="divide-border divide-y text-sm">
                    {summary.recentActivity.slice(0, 12).map((act) => (
                      <li key={act.id} className="flex items-start justify-between gap-3 py-2.5">
                        <div className="min-w-0">
                          <span className="text-navy block truncate font-medium">
                            {act.action.replace(/_/g, ' ')}
                          </span>
                          <span className="text-muted block truncate text-xs">
                            {act.actorName} · {act.entityType.replace(/_/g, ' ')}
                          </span>
                        </div>
                        <span className="text-muted shrink-0 text-xs whitespace-nowrap tabular-nums">
                          {formatDate(new Date(act.occurredAt), timeZone)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>

          {/* Row 3: Status distribution donut + Calibration trends (6/12/24M) */}
          <div className="grid gap-6 lg:grid-cols-2">
            <section className="border-border flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-navy text-base font-semibold">Equipment status distribution</h2>
                <button
                  type="button"
                  onClick={() => setShowDistTable((v) => !v)}
                  className="text-royal-strong inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium hover:underline"
                >
                  <TableIcon size={14} aria-hidden="true" />
                  {showDistTable ? 'Show chart' : 'View as table'}
                </button>
              </div>
              {showDistTable ? (
                <div role="region" aria-label="Status distribution table" tabIndex={0}>
                  <table className="w-full border-separate border-spacing-0 text-left text-xs">
                    <thead>
                      <tr>
                        <th className="border-border bg-bg text-muted border-b px-3 py-2 font-semibold">
                          Status
                        </th>
                        <th className="border-border bg-bg text-muted border-b px-3 py-2 text-right font-semibold">
                          Count
                        </th>
                        <th className="border-border bg-bg text-muted border-b px-3 py-2 text-right font-semibold">
                          Share (%)
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {summary.statusDistribution.map((s) => (
                        <tr key={s.status}>
                          <td className="border-border text-navy border-b px-3 py-2 font-medium">
                            {STATUS_LABELS[s.status]}
                          </td>
                          <td className="border-border text-navy border-b px-3 py-2 text-right tabular-nums">
                            {s.count}
                          </td>
                          <td className="border-border text-muted border-b px-3 py-2 text-right tabular-nums">
                            {totalForDonut === 0
                              ? '0.0'
                              : ((s.count / totalForDonut) * 100).toFixed(1)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-6">
                  <svg
                    width="140"
                    height="140"
                    viewBox="0 0 140 140"
                    role="img"
                    aria-label="Equipment status distribution chart"
                    className="shrink-0"
                  >
                    <circle
                      cx="70"
                      cy="70"
                      r={radius}
                      fill="none"
                      stroke="#e8ecf2"
                      strokeWidth="18"
                    />
                    {segments.map((seg) => (
                      <circle
                        key={seg.status}
                        cx="70"
                        cy="70"
                        r={radius}
                        fill="none"
                        stroke={STATUS_COLORS[seg.status]}
                        strokeWidth={activeSlice === seg.status ? 22 : 18}
                        strokeDasharray={`${seg.length} ${circumference}`}
                        strokeDashoffset={seg.offset}
                        transform="rotate(-90 70 70)"
                        className="cursor-pointer transition-[stroke-width] duration-150"
                        onMouseEnter={() => setActiveSlice(seg.status)}
                        onMouseLeave={() => setActiveSlice(null)}
                      >
                        <title>
                          {`${STATUS_LABELS[seg.status]}: ${seg.count} (${((seg.count / totalForDonut) * 100).toFixed(1)}%)`}
                        </title>
                      </circle>
                    ))}
                    <text
                      x="70"
                      y="68"
                      textAnchor="middle"
                      className="fill-navy text-lg font-semibold tabular-nums"
                    >
                      {focusedSlice ? focusedSlice.count : totalForDonut}
                    </text>
                    <text x="70" y="84" textAnchor="middle" className="fill-muted text-[10px]">
                      {focusedSlice
                        ? `${((focusedSlice.count / Math.max(1, totalForDonut)) * 100).toFixed(0)}%`
                        : 'total'}
                    </text>
                  </svg>
                  <ul className="flex min-w-44 flex-1 flex-col gap-1 text-sm">
                    {summary.statusDistribution.map((s) => (
                      <li key={s.status}>
                        <button
                          type="button"
                          onMouseEnter={() => setActiveSlice(s.status)}
                          onMouseLeave={() => setActiveSlice(null)}
                          onFocus={() => setActiveSlice(s.status)}
                          onBlur={() => setActiveSlice(null)}
                          className={clsx(
                            'flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1 text-left transition-colors duration-150',
                            activeSlice === s.status ? 'bg-bg' : 'hover:bg-bg/60',
                          )}
                        >
                          <span className="text-navy flex items-center gap-2">
                            <span
                              className="size-2.5 shrink-0 rounded-full"
                              style={{ backgroundColor: STATUS_COLORS[s.status] }}
                              aria-hidden="true"
                            />
                            {STATUS_LABELS[s.status]}
                          </span>
                          <span className="text-navy font-semibold tabular-nums">{s.count}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>

            <section className="border-border flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-navy text-base font-semibold">
                  Calibration results ({trendMonths} months)
                </h2>
                <div className="flex items-center gap-2">
                  <div
                    role="group"
                    aria-label="Trend date range"
                    className="border-border bg-bg inline-flex rounded-lg border p-0.5 text-xs"
                  >
                    {MONTH_RANGES.map((m) => (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={trendMonths === m}
                        onClick={() => void selectTrendRange(m)}
                        className={clsx(
                          'cursor-pointer rounded-md px-2 py-1 font-medium transition-colors duration-150',
                          trendMonths === m ? 'bg-white text-navy' : 'text-muted hover:text-navy',
                        )}
                      >
                        {m}M
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowTrendTable((v) => !v)}
                    className="text-royal-strong inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium hover:underline"
                  >
                    <TableIcon size={14} aria-hidden="true" />
                    {showTrendTable ? 'Show chart' : 'View as table'}
                  </button>
                </div>
              </div>

              {trendError ? (
                <p role="alert" className="text-status-overdue text-xs font-medium">
                  {trendError}
                </p>
              ) : null}

              {!hasTrends ? (
                <p className="text-muted py-10 text-center text-sm">
                  No calibration records recorded in this period.
                </p>
              ) : showTrendTable ? (
                <div
                  role="region"
                  aria-label="Monthly calibration trend table"
                  tabIndex={0}
                  className="max-h-56 overflow-auto"
                >
                  <table className="w-full border-separate border-spacing-0 text-left text-xs">
                    <thead>
                      <tr>
                        <th className="border-border bg-bg text-muted sticky top-0 border-b px-2 py-2 font-semibold">
                          Month
                        </th>
                        <th className="border-border bg-bg text-muted sticky top-0 border-b px-2 py-2 text-right font-semibold">
                          Pass
                        </th>
                        <th className="border-border bg-bg text-muted sticky top-0 border-b px-2 py-2 text-right font-semibold">
                          Conditional
                        </th>
                        <th className="border-border bg-bg text-muted sticky top-0 border-b px-2 py-2 text-right font-semibold">
                          Fail
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {trends.map((t) => (
                        <tr key={t.month}>
                          <td className="border-border text-navy border-b px-2 py-1.5 font-mono">
                            {t.month}
                          </td>
                          <td className="border-border text-navy border-b px-2 py-1.5 text-right tabular-nums">
                            {t.pass}
                          </td>
                          <td className="border-border text-navy border-b px-2 py-1.5 text-right tabular-nums">
                            {t.conditional}
                          </td>
                          <td className="border-border text-navy border-b px-2 py-1.5 text-right tabular-nums">
                            {t.fail}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div
                  className={clsx(
                    'flex flex-col gap-3',
                    loadingTrends && 'opacity-60 transition-opacity',
                  )}
                >
                  <div className="text-muted flex min-h-5 flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="bg-status-available size-2 rounded-full"
                          aria-hidden="true"
                        />
                        Pass
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span className="bg-status-due size-2 rounded-full" aria-hidden="true" />
                        Conditional
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <span
                          className="bg-status-overdue size-2 rounded-full"
                          aria-hidden="true"
                        />
                        Fail
                      </span>
                    </div>
                    {focusedMonthData ? (
                      <span className="text-navy font-medium tabular-nums">
                        {focusedMonthData.month}: {focusedMonthData.pass} pass ·{' '}
                        {focusedMonthData.conditional} cond · {focusedMonthData.fail} fail
                      </span>
                    ) : (
                      <span>Hover or focus a bar for exact values</span>
                    )}
                  </div>

                  <div
                    className="flex h-36 items-end gap-1 pt-2"
                    aria-label="Monthly calibration chart"
                  >
                    {trends.map((t) => {
                      const total = t.pass + t.fail + t.conditional;
                      const pct = (total / maxTrendTotal) * 100;
                      const isActive = activeMonth === t.month;
                      return (
                        <button
                          key={t.month}
                          type="button"
                          aria-label={`${t.month}: ${t.pass} pass, ${t.conditional} conditional, ${t.fail} fail`}
                          onMouseEnter={() => setActiveMonth(t.month)}
                          onMouseLeave={() => setActiveMonth(null)}
                          onFocus={() => setActiveMonth(t.month)}
                          onBlur={() => setActiveMonth(null)}
                          className="flex flex-1 cursor-pointer flex-col items-center gap-1 rounded focus-visible:outline-2"
                        >
                          <div
                            className={clsx(
                              'bg-bg flex h-24 w-full flex-col justify-end overflow-hidden rounded-t transition-opacity duration-150',
                              activeMonth && !isActive && 'opacity-50',
                            )}
                          >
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
                          <span className="text-muted text-[10px] tabular-nums">
                            {t.month.slice(5)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Row 4: Department summary table */}
          <section className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-navy text-base font-semibold">Department summary</h2>
              <Link
                href="/reports"
                className="text-royal-strong text-xs font-medium hover:underline"
              >
                Reports &amp; exports
              </Link>
            </div>
            <DepartmentSummaryTable
              rows={departments}
              ariaLabel="Dashboard department summary table"
            />
          </section>
        </>
      )}
    </div>
  );
}
