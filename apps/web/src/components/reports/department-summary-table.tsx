'use client';

import Link from 'next/link';
import { useMemo } from 'react';
import { SortableTh, compareNullableValues, useTableSort } from '@/components/ui/sortable-table';

export interface DepartmentSummaryRow {
  readonly departmentId: string;
  readonly departmentName: string;
  readonly total: number;
  readonly available: number;
  readonly restricted: number;
  readonly dueSoon: number;
  readonly overdue: number;
  readonly underMaintenance: number;
  readonly outOfService: number;
  readonly onTimePct: number | null;
}

type SortKey =
  | 'departmentName'
  | 'total'
  | 'available'
  | 'restricted'
  | 'dueSoon'
  | 'overdue'
  | 'underMaintenance'
  | 'outOfService'
  | 'onTimePct';

export function DepartmentSummaryTable({
  rows,
  ariaLabel = 'Department summary table',
}: {
  rows: readonly DepartmentSummaryRow[];
  ariaLabel?: string;
}) {
  const { sort, toggleSort, announcement } = useTableSort<SortKey>('departmentName', 'asc');

  const sortedRows = useMemo(() => {
    if (!sort.key) return rows;
    return [...rows].sort((a, b) => compareNullableValues(a[sort.key!], b[sort.key!], sort.dir));
  }, [rows, sort]);

  return (
    <div
      role="region"
      aria-label={ariaLabel}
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
              compact
              sortKey="departmentName"
              label="Department"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="total"
              label="Total"
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="available"
              label="Available"
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="restricted"
              label="Restricted"
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="dueSoon"
              label="Due soon"
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="overdue"
              label="Overdue"
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="underMaintenance"
              label="Maint."
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="outOfService"
              label="Out of svc"
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              compact
              sortKey="onTimePct"
              label="On-time %"
              align="right"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
          </tr>
        </thead>
        <tbody>
          {sortedRows.length === 0 ? (
            <tr>
              <td colSpan={9} className="text-muted px-4 py-8 text-center">
                No departments configured yet.
              </td>
            </tr>
          ) : (
            sortedRows.map((r) => (
              <tr key={r.departmentId} className="hover:bg-bg/50 transition-colors duration-150">
                <td className="border-border border-b px-2 py-3 font-medium">
                  <Link
                    href={`/equipment?departmentId=${r.departmentId}`}
                    className="text-royal-strong hover:underline"
                  >
                    {r.departmentName}
                  </Link>
                </td>
                <td className="border-border text-navy border-b px-2 py-3 text-right tabular-nums">
                  {r.total}
                </td>
                <td className="border-border text-navy border-b px-2 py-3 text-right tabular-nums">
                  {r.available}
                </td>
                <td className="border-border text-navy border-b px-2 py-3 text-right tabular-nums">
                  {r.restricted}
                </td>
                <td className="border-border text-navy border-b px-2 py-3 text-right tabular-nums">
                  {r.dueSoon}
                </td>
                <td
                  className={`border-border border-b px-2 py-3 text-right tabular-nums ${
                    r.overdue > 0 ? 'text-status-overdue font-semibold' : 'text-navy'
                  }`}
                >
                  {r.overdue}
                </td>
                <td className="border-border text-navy border-b px-2 py-3 text-right tabular-nums">
                  {r.underMaintenance}
                </td>
                <td
                  className={`border-border border-b px-2 py-3 text-right tabular-nums ${
                    r.outOfService > 0 ? 'text-status-out font-semibold' : 'text-navy'
                  }`}
                >
                  {r.outOfService}
                </td>
                <td className="border-border text-navy border-b px-2 py-3 text-right whitespace-nowrap tabular-nums">
                  {r.onTimePct === null ? 'n/a' : `${r.onTimePct.toFixed(1)}%`}
                </td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}
