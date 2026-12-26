'use client';

import clsx from 'clsx';
import { ArrowUp, ArrowUpDown } from 'lucide-react';
import { useCallback, useState } from 'react';

export type SortDirection = 'asc' | 'desc';

export interface SortState<K extends string> {
  readonly key: K | null;
  readonly dir: SortDirection;
}

/**
 * 3-state accessible table sort controller (ascending -> descending -> default order).
 */
export function useTableSort<K extends string>(
  defaultKey: K | null = null,
  defaultDir: SortDirection = 'asc',
) {
  const [sort, setSort] = useState<SortState<K>>({ key: defaultKey, dir: defaultDir });
  const [announcement, setAnnouncement] = useState('');

  const toggleSort = useCallback((key: K, label: string) => {
    setSort((prev) => {
      if (prev.key !== key) {
        setAnnouncement(`Sorted by ${label}, ascending.`);
        return { key, dir: 'asc' };
      }
      if (prev.dir === 'asc') {
        setAnnouncement(`Sorted by ${label}, descending.`);
        return { key, dir: 'desc' };
      }
      setAnnouncement('Sort reset to default order.');
      return { key: null, dir: 'asc' };
    });
  }, []);

  return { sort, toggleSort, announcement };
}

interface SortableThProps<K extends string> {
  sortKey: K;
  label: string;
  activeKey: K | null;
  direction: SortDirection;
  onSort: (key: K, label: string) => void;
  align?: 'left' | 'right';
  className?: string;
  compact?: boolean;
}

/**
 * Sticky opaque column header with a keyboard-accessible sort button, aria-sort, and subtle
 * rotating direction chevron (instant under prefers-reduced-motion).
 */
export function SortableTh<K extends string>({
  sortKey,
  label,
  activeKey,
  direction,
  onSort,
  align = 'left',
  className,
  compact = false,
}: SortableThProps<K>) {
  const isActive = activeKey === sortKey;
  return (
    <th
      scope="col"
      aria-sort={isActive ? (direction === 'asc' ? 'ascending' : 'descending') : undefined}
      className={clsx(
        'border-border bg-bg text-muted sticky top-0 z-10 border-b text-xs font-semibold whitespace-nowrap',
        compact ? 'px-2 py-2' : 'px-4 py-2',
        align === 'right' ? 'text-right' : 'text-left',
        className,
      )}
    >
      <button
        type="button"
        onClick={() => onSort(sortKey, label)}
        className={clsx(
          'hover:text-navy inline-flex min-h-7 cursor-pointer items-center gap-1 rounded px-1 py-1 transition-colors duration-150 ease-out',
          isActive && 'text-navy',
          align === 'right' && 'flex-row-reverse',
        )}
      >
        <span>{label}</span>
        {isActive ? (
          <ArrowUp
            size={13}
            aria-hidden="true"
            className={clsx(
              'shrink-0 transition-transform duration-150 ease-out',
              direction === 'desc' && 'rotate-180',
            )}
          />
        ) : (
          <ArrowUpDown size={13} aria-hidden="true" className="shrink-0 opacity-50" />
        )}
      </button>
    </th>
  );
}

/** Static matching-height skeleton rows while loading (no looping pulse animation). */
export function TableSkeletonRows({ columns, rows = 5 }: { columns: number; rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }).map((_, rowIdx) => (
        <tr key={rowIdx} aria-hidden="true">
          {Array.from({ length: columns }).map((__, colIdx) => (
            <td key={colIdx} className="border-border border-b px-4 py-3">
              <div className="bg-bg h-4 w-3/4 rounded" />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

/** Generic client-side comparator placing null/undefined values last in both directions. */
export function compareNullableValues(
  a: string | number | null | undefined,
  b: string | number | null | undefined,
  dir: SortDirection,
): number {
  const aEmpty = a === null || a === undefined || a === '';
  const bEmpty = b === null || b === undefined || b === '';
  if (aEmpty && bEmpty) return 0;
  if (aEmpty) return 1;
  if (bEmpty) return -1;
  const cmp =
    typeof a === 'number' && typeof b === 'number'
      ? a - b
      : String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
  return dir === 'asc' ? cmp : -cmp;
}
