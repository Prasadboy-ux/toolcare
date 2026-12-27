'use client';

import { CalendarCheck2, CalendarRange, CheckCircle2, Table2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  CALIBRATION_WORKFLOW_MODES,
  formatCalendarDate,
  type CalibrationWorkflowMode,
  type EquipmentStatus,
} from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { inputClasses, selectClasses } from '@/components/ui/form-field';
import { SortableTh, compareNullableValues, useTableSort } from '@/components/ui/sortable-table';
import { StatusBadge } from '@/components/ui/status-badge';
import { apiRequest } from '@/lib/api-client';

export interface DueScheduleRow {
  readonly id: string;
  readonly equipmentCode: string;
  readonly name: string;
  readonly departmentName: string;
  readonly nextDueDate: string;
  readonly currentStatus: EquipmentStatus;
  readonly restrictedUse: boolean;
}

export interface ScheduleProviderOption {
  readonly id: string;
  readonly name: string;
  readonly qualificationStatus: string;
}

type SortKey = 'code' | 'name' | 'department' | 'nextDueDate' | 'status';

const WINDOW_PRESETS = [14, 30, 60, 90] as const;

export function DueScheduleTable({
  rows,
  dueWindowDays,
  activeFilterDays = null,
  canSchedule = false,
  providers = [],
}: {
  rows: readonly DueScheduleRow[];
  dueWindowDays: number;
  activeFilterDays?: number | null;
  canSchedule?: boolean;
  providers?: readonly ScheduleProviderOption[];
}) {
  const { sort, toggleSort, announcement } = useTableSort<SortKey>('nextDueDate', 'asc');
  const [viewMode, setViewMode] = useState<'table' | 'calendar'>('table');
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [searchText, setSearchText] = useState('');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const [bulkOpen, setBulkOpen] = useState(false);
  const [requestedDueDate, setRequestedDueDate] = useState('');
  const [workflowMode, setWorkflowMode] = useState<CalibrationWorkflowMode>('OUTSOURCED');
  const [providerId, setProviderId] = useState('');
  const [acceptanceReq, setAcceptanceReq] = useState(
    'Per approved instrument calibration specification',
  );
  const [scheduling, setScheduling] = useState(false);
  const [scheduleMsg, setScheduleMsg] = useState<string | null>(null);
  const [scheduleError, setScheduleError] = useState<string | null>(null);

  const departments = useMemo(
    () => Array.from(new Set(rows.map((r) => r.departmentName))).sort(),
    [rows],
  );

  const filteredRows = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return rows.filter((r) => {
      if (departmentFilter && r.departmentName !== departmentFilter) return false;
      if (q && !r.equipmentCode.toLowerCase().includes(q) && !r.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [rows, departmentFilter, searchText]);

  const sortedRows = useMemo(() => {
    if (!sort.key) return filteredRows;
    return [...filteredRows].sort((a, b) => {
      switch (sort.key) {
        case 'code':
          return compareNullableValues(a.equipmentCode, b.equipmentCode, sort.dir);
        case 'name':
          return compareNullableValues(a.name, b.name, sort.dir);
        case 'department':
          return compareNullableValues(a.departmentName, b.departmentName, sort.dir);
        case 'nextDueDate':
          return compareNullableValues(a.nextDueDate, b.nextDueDate, sort.dir);
        case 'status':
          return compareNullableValues(a.currentStatus, b.currentStatus, sort.dir);
        default:
          return 0;
      }
    });
  }, [filteredRows, sort]);

  const monthlyGroups = useMemo(() => {
    const groups = new Map<string, DueScheduleRow[]>();
    for (const row of sortedRows) {
      const monthKey = row.nextDueDate.slice(0, 7);
      const list = groups.get(monthKey) ?? [];
      list.push(row);
      groups.set(monthKey, list);
    }
    return Array.from(groups.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [sortedRows]);

  function toggleSelection(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  }

  function toggleSelectAllVisible() {
    const visibleIds = sortedRows.map((r) => r.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    setSelectedIds(allSelected ? [] : visibleIds);
  }

  async function handleBulkSchedule(event: React.FormEvent) {
    event.preventDefault();
    if (selectedIds.length === 0 || !requestedDueDate) {
      setScheduleError('Select at least one instrument and target due date.');
      return;
    }
    setScheduling(true);
    setScheduleError(null);
    setScheduleMsg(null);
    const res = await apiRequest<{ data: { createdCount: number; requestCodes: string[] } }>(
      '/api/v1/calibrations/bulk-schedule',
      {
        method: 'POST',
        body: {
          equipmentIds: selectedIds,
          requestedDueDate,
          workflowMode,
          assignedProviderId: providerId || null,
          acceptanceRequirements: acceptanceReq.trim(),
        },
      },
    );
    setScheduling(false);
    if (!res.ok) {
      setScheduleError(res.error.message);
      return;
    }
    setScheduleMsg(
      `Scheduled ${res.data.data.createdCount} calibration request(s): ${res.data.data.requestCodes.join(', ')}.`,
    );
    setSelectedIds([]);
    setBulkOpen(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="border-border shadow-card flex flex-wrap items-center justify-between gap-3 rounded-(--radius-card) border bg-white p-4">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-muted text-xs font-medium">Window:</span>
          <Link
            href="/calibrations/due"
            className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
              activeFilterDays === null
                ? 'bg-royal text-white'
                : 'bg-bg text-navy hover:bg-border/60'
            }`}
          >
            Company default
          </Link>
          {WINDOW_PRESETS.map((days) => (
            <Link
              key={days}
              href={`/calibrations/due?days=${days}`}
              className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors tabular-nums ${
                activeFilterDays === days
                  ? 'bg-royal text-white'
                  : 'bg-bg text-navy hover:bg-border/60'
              }`}
            >
              {days} days
            </Link>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="search"
            aria-label="Filter due instruments"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            placeholder="Filter code or name…"
            className={`${inputClasses} w-44`}
          />
          <select
            aria-label="Filter by department"
            value={departmentFilter}
            onChange={(e) => setDepartmentFilter(e.target.value)}
            className={`${selectClasses} w-44`}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <div
            role="group"
            aria-label="Schedule display mode"
            className="border-border inline-flex rounded-md border p-0.5"
          >
            <button
              type="button"
              onClick={() => setViewMode('table')}
              aria-pressed={viewMode === 'table'}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                viewMode === 'table' ? 'bg-navy text-white' : 'text-muted hover:text-navy'
              }`}
            >
              <Table2 size={14} aria-hidden="true" />
              Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('calendar')}
              aria-pressed={viewMode === 'calendar'}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium ${
                viewMode === 'calendar' ? 'bg-navy text-white' : 'text-muted hover:text-navy'
              }`}
            >
              <CalendarRange size={14} aria-hidden="true" />
              Monthly view
            </button>
          </div>
        </div>
      </div>

      {scheduleMsg ? (
        <div
          role="status"
          className="bg-status-ok-bg text-status-ok flex items-center justify-between gap-3 rounded-lg border border-current/20 px-4 py-3 text-sm font-medium"
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 size={16} aria-hidden="true" />
            {scheduleMsg}
          </span>
          <Link href="/calibrations/workflow" className="underline">
            View in Calibration management
          </Link>
        </div>
      ) : null}

      {scheduleError ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {scheduleError}
        </p>
      ) : null}

      {canSchedule && selectedIds.length > 0 ? (
        <div className="border-royal/30 bg-royal/5 flex flex-wrap items-center justify-between gap-3 rounded-(--radius-card) border p-4">
          <span className="text-navy text-sm font-medium tabular-nums">
            {selectedIds.length} instrument(s) selected for calibration planning
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSelectedIds([])}
              className={buttonClasses('secondary')}
            >
              Clear selection
            </button>
            <button
              type="button"
              onClick={() => setBulkOpen((prev) => !prev)}
              className={buttonClasses('primary')}
            >
              {bulkOpen ? 'Hide bulk planner' : 'Plan bulk calibration'}
            </button>
          </div>

          {bulkOpen ? (
            <form
              onSubmit={(e) => void handleBulkSchedule(e)}
              className="border-border mt-2 grid w-full gap-3 rounded-lg border bg-white p-4 sm:grid-cols-2 lg:grid-cols-4"
            >
              <label className="text-navy flex flex-col gap-1 text-xs font-medium">
                Requested due date
                <input
                  type="date"
                  value={requestedDueDate}
                  onChange={(e) => setRequestedDueDate(e.target.value)}
                  className={inputClasses}
                  required
                />
              </label>
              <label className="text-navy flex flex-col gap-1 text-xs font-medium">
                Workflow mode
                <select
                  value={workflowMode}
                  onChange={(e) => setWorkflowMode(e.target.value as CalibrationWorkflowMode)}
                  className={selectClasses}
                >
                  {CALIBRATION_WORKFLOW_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-navy flex flex-col gap-1 text-xs font-medium">
                Assigned provider (optional)
                <select
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">Internal / Assign later</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.qualificationStatus})
                    </option>
                  ))}
                </select>
              </label>
              <label className="text-navy flex flex-col gap-1 text-xs font-medium">
                Acceptance requirement
                <input
                  type="text"
                  value={acceptanceReq}
                  onChange={(e) => setAcceptanceReq(e.target.value)}
                  className={inputClasses}
                  required
                />
              </label>
              <div className="flex justify-end sm:col-span-2 lg:col-span-4">
                <button type="submit" disabled={scheduling} className={buttonClasses('primary')}>
                  {scheduling ? 'Scheduling…' : `Create ${selectedIds.length} request(s)`}
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}

      {viewMode === 'table' ? (
        <div
          role="region"
          aria-label="Calibration schedule table"
          tabIndex={0}
          className="border-border max-h-[70vh] overflow-auto rounded-(--radius-card) border bg-white"
        >
          <span className="sr-only" aria-live="polite">
            {announcement}
          </span>
          <table className="w-full border-separate border-spacing-0 text-left text-sm">
            <thead>
              <tr>
                {canSchedule ? (
                  <th className="border-border bg-bg sticky top-0 z-10 w-10 border-b px-3 py-3">
                    <input
                      type="checkbox"
                      aria-label="Select all visible due instruments"
                      checked={
                        sortedRows.length > 0 && sortedRows.every((r) => selectedIds.includes(r.id))
                      }
                      onChange={toggleSelectAllVisible}
                      className="size-4 accent-royal"
                    />
                  </th>
                ) : null}
                <SortableTh
                  sortKey="code"
                  label="Code"
                  activeKey={sort.key}
                  direction={sort.dir}
                  onSort={toggleSort}
                />
                <SortableTh
                  sortKey="name"
                  label="Instrument"
                  activeKey={sort.key}
                  direction={sort.dir}
                  onSort={toggleSort}
                />
                <SortableTh
                  sortKey="department"
                  label="Department"
                  activeKey={sort.key}
                  direction={sort.dir}
                  onSort={toggleSort}
                />
                <SortableTh
                  sortKey="nextDueDate"
                  label="Due date"
                  activeKey={sort.key}
                  direction={sort.dir}
                  onSort={toggleSort}
                />
                <SortableTh
                  sortKey="status"
                  label="Status"
                  activeKey={sort.key}
                  direction={sort.dir}
                  onSort={toggleSort}
                />
              </tr>
            </thead>
            <tbody>
              {sortedRows.length === 0 ? (
                <tr>
                  <td colSpan={canSchedule ? 6 : 5} className="px-6 py-12 text-center">
                    <div className="flex flex-col items-center gap-2">
                      <CalendarCheck2 size={24} className="text-muted" aria-hidden="true" />
                      <p className="text-navy text-sm font-medium">All caught up</p>
                      <p className="text-muted text-sm">
                        No instruments match the current filter within the {dueWindowDays}-day
                        window.
                      </p>
                    </div>
                  </td>
                </tr>
              ) : (
                sortedRows.map((item) => (
                  <tr key={item.id} className="hover:bg-bg/50 transition-colors duration-150">
                    {canSchedule ? (
                      <td className="border-border border-b px-3 py-3">
                        <input
                          type="checkbox"
                          aria-label={`Select ${item.equipmentCode}`}
                          checked={selectedIds.includes(item.id)}
                          onChange={() => toggleSelection(item.id)}
                          className="size-4 accent-royal"
                        />
                      </td>
                    ) : null}
                    <td className="border-border border-b px-4 py-3 font-mono text-xs font-semibold whitespace-nowrap">
                      <Link
                        href={`/equipment/${item.id}`}
                        className="text-royal-strong hover:underline"
                      >
                        {item.equipmentCode}
                      </Link>
                    </td>
                    <td className="border-border text-navy border-b px-4 py-3 font-medium">
                      {item.name}
                    </td>
                    <td className="border-border text-muted border-b px-4 py-3">
                      {item.departmentName}
                    </td>
                    <td className="border-border text-navy border-b px-4 py-3 whitespace-nowrap tabular-nums">
                      {formatCalendarDate(item.nextDueDate)}
                    </td>
                    <td className="border-border border-b px-4 py-3">
                      <StatusBadge status={item.currentStatus} restricted={item.restrictedUse} />
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {monthlyGroups.length === 0 ? (
            <div className="border-border col-span-full rounded-(--radius-card) border bg-white p-8 text-center text-sm text-muted">
              No scheduled instruments match the active filters.
            </div>
          ) : (
            monthlyGroups.map(([monthKey, items]) => (
              <section
                key={monthKey}
                className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-4"
              >
                <div className="border-border flex items-center justify-between border-b pb-2">
                  <h2 className="text-navy font-mono text-sm font-semibold">{monthKey}</h2>
                  <span className="bg-bg text-muted rounded-full px-2 py-0.5 text-xs font-medium tabular-nums">
                    {items.length} due
                  </span>
                </div>
                <ul className="flex flex-col gap-2">
                  {items.map((item) => (
                    <li
                      key={item.id}
                      className="border-border flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-xs"
                    >
                      <div className="min-w-0">
                        <Link
                          href={`/equipment/${item.id}`}
                          className="text-royal-strong font-mono font-semibold hover:underline"
                        >
                          {item.equipmentCode}
                        </Link>
                        <p className="text-navy truncate font-medium">{item.name}</p>
                        <p className="text-muted truncate">{item.departmentName}</p>
                      </div>
                      <div className="shrink-0 text-right">
                        <p className="text-navy font-medium tabular-nums">
                          {formatCalendarDate(item.nextDueDate)}
                        </p>
                        <StatusBadge status={item.currentStatus} restricted={item.restrictedUse} />
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}
