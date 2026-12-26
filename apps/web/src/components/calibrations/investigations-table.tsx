'use client';

import { AlertOctagon, AlertTriangle, CheckCircle2, Clock, ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { useMemo } from 'react';
import { formatDate } from '@toolcare/domain';
import { SortableTh, compareNullableValues, useTableSort } from '@/components/ui/sortable-table';

export interface InvestigationRow {
  readonly id: string;
  readonly equipmentCode: string;
  readonly equipmentName: string;
  readonly triggerResult: string;
  readonly status: 'OPEN' | 'CLOSED';
  readonly openedAt: string;
  readonly decision: string | null;
}

type SortKey = 'equipment' | 'trigger' | 'status' | 'openedAt' | 'decision';

export function InvestigationsTable({
  rows,
  timeZone,
}: {
  rows: readonly InvestigationRow[];
  timeZone: string;
}) {
  const { sort, toggleSort, announcement } = useTableSort<SortKey>(null, 'asc');

  const sortedRows = useMemo(() => {
    if (!sort.key) return rows;
    return [...rows].sort((a, b) => {
      switch (sort.key) {
        case 'equipment':
          return compareNullableValues(a.equipmentCode, b.equipmentCode, sort.dir);
        case 'trigger':
          return compareNullableValues(a.triggerResult, b.triggerResult, sort.dir);
        case 'status':
          return compareNullableValues(a.status, b.status, sort.dir);
        case 'openedAt':
          return compareNullableValues(a.openedAt, b.openedAt, sort.dir);
        case 'decision':
          return compareNullableValues(a.decision, b.decision, sort.dir);
        default:
          return 0;
      }
    });
  }, [rows, sort]);

  return (
    <div
      role="region"
      aria-label="Investigations table"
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
              sortKey="equipment"
              label="Equipment"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              sortKey="trigger"
              label="Trigger"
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
            <SortableTh
              sortKey="openedAt"
              label="Opened"
              activeKey={sort.key}
              direction={sort.dir}
              onSort={toggleSort}
            />
            <SortableTh
              sortKey="decision"
              label="Decision"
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
                  <ShieldAlert size={24} className="text-muted" aria-hidden="true" />
                  <p className="text-navy text-sm font-medium">No investigations recorded</p>
                  <p className="text-muted text-sm">
                    Fail and conditional calibration results automatically open an investigation
                    here.
                  </p>
                </div>
              </td>
            </tr>
          ) : (
            sortedRows.map((inv) => {
              const isFail = inv.triggerResult === 'FAIL';
              const isOpen = inv.status === 'OPEN';
              return (
                <tr key={inv.id} className="hover:bg-bg/50 transition-colors duration-150">
                  <td className="border-border border-b px-4 py-3">
                    <Link
                      href={`/investigations/${inv.id}`}
                      className="text-royal-strong font-medium hover:underline"
                    >
                      <span className="font-mono text-xs font-semibold">{inv.equipmentCode}</span>
                      <span className="text-navy ms-2 font-normal">{inv.equipmentName}</span>
                    </Link>
                  </td>
                  <td className="border-border border-b px-4 py-3 whitespace-nowrap">
                    <span
                      className={
                        isFail
                          ? 'bg-status-out-bg text-status-out inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold'
                          : 'bg-status-due-bg text-status-due inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold'
                      }
                    >
                      {isFail ? (
                        <AlertOctagon size={13} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={13} aria-hidden="true" />
                      )}
                      {isFail ? 'Fail' : 'Conditional'}
                    </span>
                  </td>
                  <td className="border-border border-b px-4 py-3 whitespace-nowrap">
                    <span
                      className={
                        isOpen
                          ? 'bg-status-overdue-bg text-status-overdue inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold'
                          : 'bg-status-available-bg text-status-available inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-semibold'
                      }
                    >
                      {isOpen ? (
                        <Clock size={13} aria-hidden="true" />
                      ) : (
                        <CheckCircle2 size={13} aria-hidden="true" />
                      )}
                      {isOpen ? 'Open' : 'Closed'}
                    </span>
                  </td>
                  <td className="border-border text-muted border-b px-4 py-3 whitespace-nowrap tabular-nums">
                    {formatDate(new Date(inv.openedAt), timeZone)}
                  </td>
                  <td className="border-border text-muted border-b px-4 py-3 whitespace-nowrap">
                    {inv.decision ? inv.decision.replace(/_/g, ' ') : 'Pending'}
                  </td>
                </tr>
              );
            })
          )}
        </tbody>
      </table>
    </div>
  );
}
