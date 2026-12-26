import clsx from 'clsx';
import {
  AlertOctagon,
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Wrench,
  type LucideIcon,
} from 'lucide-react';

export type EquipmentStatusValue =
  'AVAILABLE' | 'CALIBRATION_DUE' | 'OVERDUE' | 'UNDER_MAINTENANCE' | 'OUT_OF_SERVICE';

interface StatusMeta {
  readonly label: string;
  readonly icon: LucideIcon;
  readonly className: string;
}

/**
 * Equipment status badge tokens from UI_UX_GUIDELINES.md §2.
 * Always displays color + icon + text label (WCAG 1.4.1).
 * When `restricted` is true on AVAILABLE, shows explicit "Restricted Use" styling (never plain AVAILABLE).
 */
const STATUS_META: Readonly<Record<EquipmentStatusValue, StatusMeta>> = {
  AVAILABLE: {
    label: 'Available',
    icon: CheckCircle2,
    className: 'bg-status-available-bg text-status-available',
  },
  CALIBRATION_DUE: {
    label: 'Calibration due',
    icon: Clock,
    className: 'bg-status-due-bg text-status-due',
  },
  OVERDUE: {
    label: 'Overdue',
    icon: AlertOctagon,
    className: 'bg-status-overdue-bg text-status-overdue',
  },
  UNDER_MAINTENANCE: {
    label: 'Under maintenance',
    icon: Wrench,
    className: 'bg-status-maintenance-bg text-status-maintenance',
  },
  OUT_OF_SERVICE: {
    label: 'Out of service',
    icon: Ban,
    className: 'bg-status-out-bg text-status-out',
  },
};

export function StatusBadge({
  status,
  restricted,
}: {
  status: EquipmentStatusValue;
  restricted?: boolean;
}) {
  if (status === 'AVAILABLE' && restricted) {
    return (
      <span className="bg-status-due-bg text-status-due inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap">
        <AlertTriangle size={14} aria-hidden="true" className="shrink-0" />
        <span>Available — Restricted use</span>
      </span>
    );
  }
  const meta = STATUS_META[status];
  const Icon = meta.icon;
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span
        className={clsx(
          'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap',
          meta.className,
        )}
      >
        <Icon size={14} aria-hidden="true" className="shrink-0" />
        <span>{meta.label}</span>
      </span>
      {restricted ? (
        <span className="bg-status-due-bg text-status-due inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap">
          <AlertTriangle size={12} aria-hidden="true" className="shrink-0" />
          <span>Restricted</span>
        </span>
      ) : null}
    </span>
  );
}
