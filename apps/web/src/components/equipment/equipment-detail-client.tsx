'use client';

import { AlertTriangle, Ban, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { formatCalendarDate, formatDate, type EquipmentStatus } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { StatusBadge } from '@/components/ui/status-badge';
import { apiRequest } from '@/lib/api-client';

export interface EquipmentDetailData {
  id: string;
  equipmentCode: string;
  name: string;
  categoryName: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  departmentName: string;
  locationName: string;
  ownerUserName: string | null;
  calibrationRequired: boolean;
  calibrationIntervalDays: number | null;
  acceptanceCriteria: string;
  lastCalibrationDate: string | null;
  nextDueDate: string | null;
  currentStatus: EquipmentStatus;
  restrictedUse: boolean;
  restrictionText: string | null;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

interface StatusHistoryRow {
  id: string;
  previousStatus: EquipmentStatus | null;
  newStatus: EquipmentStatus;
  restrictedUse: boolean;
  restrictionText: string | null;
  reason: string;
  changedByName: string | null;
  changedAt: string;
}

interface EquipmentDetailClientProps {
  equipment: EquipmentDetailData;
  canUpdate: boolean;
  canDelete: boolean;
  canRecordCalibration: boolean;
  canCreateMaintenance: boolean;
  canReadInvestigations: boolean;
  timeZone: string;
}

type TabKey =
  'overview' | 'calibrations' | 'maintenance' | 'certificates' | 'history' | 'investigations';

export function EquipmentDetailClient({
  equipment,
  canUpdate,
  canDelete,
  canRecordCalibration,
  canCreateMaintenance,
  canReadInvestigations,
  timeZone,
}: EquipmentDetailClientProps) {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>('overview');
  const [history, setHistory] = useState<StatusHistoryRow[]>([]);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (tab !== 'history') return;
    let cancelled = false;
    void apiRequest<{ data: StatusHistoryRow[] }>(`/api/v1/equipment/${equipment.id}/history`).then(
      (res) => {
        if (cancelled || !res.ok) return;
        setHistory(res.data.data);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [tab, equipment.id]);

  async function handleDelete() {
    setDeleting(true);
    setError(null);
    const res = await apiRequest(`/api/v1/equipment/${equipment.id}`, { method: 'DELETE' });
    setDeleting(false);
    setConfirmOpen(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.push('/equipment');
    router.refresh();
  }

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'overview', label: 'Overview' },
    { key: 'calibrations', label: 'Calibration history' },
    { key: 'maintenance', label: 'Maintenance' },
    { key: 'certificates', label: 'Certificates' },
    { key: 'history', label: 'Status history' },
    ...(canReadInvestigations ? [{ key: 'investigations' as const, label: 'Investigations' }] : []),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <span className="text-muted font-mono text-xs font-semibold">
            {equipment.equipmentCode}
          </span>
          <h1 className="text-navy text-2xl font-semibold">{equipment.name}</h1>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <StatusBadge status={equipment.currentStatus} restricted={equipment.restrictedUse} />
            <span className="text-muted text-xs">
              {equipment.departmentName} · {equipment.locationName}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canRecordCalibration ? (
            <Link
              href={`/equipment/${equipment.id}/calibrations/new`}
              className={buttonClasses('primary')}
            >
              Record calibration
            </Link>
          ) : null}
          {canCreateMaintenance ? (
            <Link
              href={`/equipment/${equipment.id}/maintenance/new`}
              className={buttonClasses('secondary')}
            >
              Log maintenance
            </Link>
          ) : null}
          {canUpdate ? (
            <Link href={`/equipment/${equipment.id}/edit`} className={buttonClasses('secondary')}>
              <Pencil size={15} aria-hidden="true" />
              Edit
            </Link>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              onClick={() => setConfirmOpen(true)}
              className={buttonClasses('destructive')}
            >
              <Trash2 size={15} aria-hidden="true" />
              Delete
            </button>
          ) : null}
        </div>
      </div>

      {equipment.currentStatus === 'OUT_OF_SERVICE' ? (
        <div
          role="alert"
          className="bg-status-out-bg text-status-out flex items-start gap-3 rounded-(--radius-card) border border-current/20 p-4 text-sm font-medium"
        >
          <Ban size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div>
            This instrument is <strong>Out of Service</strong> and must not be used until released
            by a QA Manager or Administrator decision.
          </div>
        </div>
      ) : null}

      {equipment.restrictedUse ? (
        <div
          role="alert"
          className="bg-status-due-bg text-status-due flex items-start gap-3 rounded-(--radius-card) border border-current/20 p-4 text-sm font-medium"
        >
          <AlertTriangle size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div>
            <strong>Restricted use:</strong>{' '}
            {equipment.restrictionText ?? 'Use only under documented QA restriction.'}
          </div>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <div
        role="tablist"
        aria-label="Equipment sections"
        className="border-border flex gap-1 overflow-x-auto border-b"
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`px-4 py-2.5 text-sm font-medium whitespace-nowrap border-b-2 transition-colors ${
              tab === t.key
                ? 'border-royal text-royal-strong'
                : 'border-transparent text-muted hover:text-navy'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div className="border-border shadow-card grid gap-6 rounded-(--radius-card) border bg-white p-6 md:grid-cols-2">
          <dl className="grid grid-cols-[150px_1fr] gap-y-3 text-sm">
            <dt className="text-muted">Category</dt>
            <dd className="text-navy font-medium">{equipment.categoryName}</dd>
            <dt className="text-muted">Manufacturer</dt>
            <dd className="text-navy font-medium">{equipment.manufacturer}</dd>
            <dt className="text-muted">Model</dt>
            <dd className="text-navy font-medium">{equipment.model}</dd>
            <dt className="text-muted">Serial number</dt>
            <dd className="text-navy font-mono text-xs font-medium">{equipment.serialNumber}</dd>
            <dt className="text-muted">Owner</dt>
            <dd className="text-navy font-medium">{equipment.ownerUserName ?? '—'}</dd>
          </dl>
          <dl className="grid grid-cols-[150px_1fr] gap-y-3 text-sm">
            <dt className="text-muted">Calibration required</dt>
            <dd className="text-navy font-medium">
              {equipment.calibrationRequired ? 'Yes' : 'No'}
            </dd>
            <dt className="text-muted">Interval</dt>
            <dd className="text-navy font-medium">
              {equipment.calibrationIntervalDays
                ? `${equipment.calibrationIntervalDays} days`
                : '—'}
            </dd>
            <dt className="text-muted">Last calibrated</dt>
            <dd className="text-navy font-medium">
              {equipment.lastCalibrationDate
                ? formatCalendarDate(equipment.lastCalibrationDate)
                : '—'}
            </dd>
            <dt className="text-muted">Next due date</dt>
            <dd className="text-navy font-medium">
              {equipment.nextDueDate ? formatCalendarDate(equipment.nextDueDate) : '—'}
            </dd>
          </dl>
          <div className="md:col-span-2">
            <h2 className="text-navy mb-1 text-sm font-semibold">Acceptance criteria</h2>
            <p className="text-navy bg-bg rounded-lg p-3 text-sm whitespace-pre-wrap">
              {equipment.acceptanceCriteria}
            </p>
          </div>
          {equipment.notes ? (
            <div className="md:col-span-2">
              <h2 className="text-navy mb-1 text-sm font-semibold">Notes</h2>
              <p className="text-muted text-sm whitespace-pre-wrap">{equipment.notes}</p>
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === 'history' ? (
        <div className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Date</th>
                <th className="px-4 py-3 font-medium">Previous</th>
                <th className="px-4 py-3 font-medium">New status</th>
                <th className="px-4 py-3 font-medium">Reason</th>
                <th className="px-4 py-3 font-medium">Changed by</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted px-4 py-8 text-center">
                    No status history recorded yet.
                  </td>
                </tr>
              ) : (
                history.map((row) => (
                  <tr key={row.id}>
                    <td className="text-navy px-4 py-3 whitespace-nowrap">
                      {formatDate(new Date(row.changedAt), timeZone)}
                    </td>
                    <td className="text-muted px-4 py-3">
                      {row.previousStatus ? row.previousStatus.replace(/_/g, ' ') : '—'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={row.newStatus} restricted={row.restrictedUse} />
                    </td>
                    <td className="text-navy px-4 py-3">{row.reason}</td>
                    <td className="text-muted px-4 py-3">{row.changedByName ?? 'System'}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'calibrations' ||
      tab === 'maintenance' ||
      tab === 'certificates' ||
      tab === 'investigations' ? (
        <div className="border-border shadow-card text-muted rounded-(--radius-card) border bg-white p-6 text-sm">
          No records loaded for this section yet.
        </div>
      ) : null}

      <ConfirmDialog
        open={confirmOpen}
        title="Delete equipment?"
        description={`Soft-delete ${equipment.equipmentCode}. Its equipment code remains reserved. Deletion is blocked while an investigation or corrective maintenance is open.`}
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
