'use client';

import { CalendarCheck2 } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { formatCalendarDate, type EquipmentStatus } from '@toolcare/domain';
import {
  SortableTh,
  compareNullableValues,
  useTableSort,
} from '@/components/ui/sortable-table';
import { StatusBadge } from '@/components/ui/status-badge';

export interface DueScheduleRow {
  readonly id: string;
  readonly equipmentCode: string;
  readonly name: string;
  readonly departmentName: string;
  readonly nextDueDate: string;
  readonly currentStatus: EquipmentStatus;
  readonly restrictedUse: boolean;
}

type SortKey = 'code' | 'name' | 'department' | 'nextDueDate' | 'status';

export function DueScheduleTable({
  rows,
  dueWindowDays,
}: {
  rows: readonly DueScheduleRow[];
  dueWindowDays: number;
}) {
  const { sort, toggleSort, announcement } = useTableSort<SortKey>('nextDueDate', 'asc');

  const sortedRows = useMemo(() => {
    if (!sort.key) return rows;
    return [...rows].sort((a, b) => {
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
  }, [rows, sort]);

  return (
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
              <td colSpan={5} className="px-6 py-12 text-center">
                <div className="flex flex-col items-center gap-2">
                  <CalendarCheck2 size={24} className="text-muted" aria-hidden="true" />
                  <p className="text-navy text-sm font-medium">All caught up</p>
                  <p className="text-muted text-sm">
                    No instruments are overdue or due within the next {dueWindowDays} days.
                  </p>
                </div>
              </td>
            </tr>
          ) : (
            sortedRows.map((item) => (
              <tr key={item.id} className="hover:bg-bg/50 transition-colors duration-150">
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
  );
}
