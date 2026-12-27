'use client';

import { AlertTriangle, Archive, Ban, Download, Pencil, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useRef, useState } from 'react';
import {
  formatCalendarDate,
  formatDate,
  type CalibrationWorkflowMode,
  type EquipmentStatus,
} from '@toolcare/domain';
import { EquipmentQrLabel } from '@/components/equipment/equipment-qr-label';
import { IlacG24Advisor } from '@/components/equipment/ilac-g24-advisor';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField, textareaClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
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
  custodianUserName: string | null;
  measurementRange: string | null;
  resolution: string | null;
  accuracySpec: string | null;
  purchaseDate: string | null;
  calibrationRequired: boolean;
  calibrationIntervalDays: number | null;
  calibrationWorkflowMode: CalibrationWorkflowMode;
  intervalJustification: string | null;
  ilacG24ReviewDate: string | null;
  acceptanceCriteria: string;
  lastCalibrationDate: string | null;
  nextDueDate: string | null;
  currentStatus: EquipmentStatus;
  restrictedUse: boolean;
  restrictionText: string | null;
  retiredAt: string | null;
  retirementReason: string | null;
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

interface CalibrationRow {
  id: string;
  performedOn: string;
  nextDueDate: string | null;
  result: string;
  performedByName: string;
  supersededByRecordId: string | null;
  certificateId: string | null;
  certificateFilename: string | null;
  certificateWithdrawn: boolean;
}

interface MaintenanceRow {
  id: string;
  maintenanceType: string;
  completionStatus: string;
  title: string;
  startedOn: string;
  completedOn: string | null;
}

interface CertificateRow {
  id: string;
  originalFilename: string;
  sizeBytes: number;
  uploadedAt: string;
}

interface InvestigationRow {
  id: string;
  triggerResult: string;
  status: string;
  decision: string | null;
  openedAt: string;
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

const WORKFLOW_MODE_LABELS: Record<CalibrationWorkflowMode, string> = {
  OUTSOURCED: 'Outsourced accredited calibration',
  INTERNAL_CALIBRATION: 'Internal laboratory calibration',
  HYBRID: 'Hybrid (internal verification + external calibration)',
};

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
  const [tabLoading, setTabLoading] = useState(false);
  const [tabError, setTabError] = useState<string | null>(null);
  const [history, setHistory] = useState<StatusHistoryRow[]>([]);
  const [calibrations, setCalibrations] = useState<CalibrationRow[]>([]);
  const [maintenance, setMaintenance] = useState<MaintenanceRow[]>([]);
  const [certificates, setCertificates] = useState<CertificateRow[]>([]);
  const [investigations, setInvestigations] = useState<InvestigationRow[]>([]);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const [retireDialogOpen, setRetireDialogOpen] = useState(false);
  const [retireReason, setRetireReason] = useState('');
  const [retireReauthOpen, setRetireReauthOpen] = useState(false);
  const [retiring, setRetiring] = useState(false);
  const retireRef = useRef<HTMLDialogElement>(null);
  const retireTitleId = useId();

  const [error, setError] = useState<string | null>(null);
  const tabRefs = useRef<Partial<Record<TabKey, HTMLButtonElement | null>>>({});

  useEffect(() => {
    const dialog = retireRef.current;
    if (!dialog) return;
    if (retireDialogOpen && !dialog.open) dialog.showModal();
    if (!retireDialogOpen && dialog.open) dialog.close();
  }, [retireDialogOpen]);

  function selectTab(nextTab: TabKey) {
    setTab(nextTab);
    setTabError(null);
    setTabLoading(nextTab !== 'overview');
  }

  useEffect(() => {
    if (tab === 'overview') {
      return;
    }

    let cancelled = false;

    if (tab === 'history') {
      void apiRequest<{ data: StatusHistoryRow[] }>(
        `/api/v1/equipment/${equipment.id}/history`,
      ).then((res) => {
        if (cancelled) return;
        setTabLoading(false);
        if (!res.ok) setTabError(res.error.message);
        else setHistory(res.data.data);
      });
    } else if (tab === 'calibrations') {
      void apiRequest<{ data: CalibrationRow[] }>(
        `/api/v1/equipment/${equipment.id}/calibrations`,
      ).then((res) => {
        if (cancelled) return;
        setTabLoading(false);
        if (!res.ok) setTabError(res.error.message);
        else setCalibrations(res.data.data);
      });
    } else if (tab === 'maintenance') {
      void apiRequest<{ data: MaintenanceRow[] }>(
        `/api/v1/equipment/${equipment.id}/maintenance`,
      ).then((res) => {
        if (cancelled) return;
        setTabLoading(false);
        if (!res.ok) setTabError(res.error.message);
        else setMaintenance(res.data.data);
      });
    } else if (tab === 'certificates') {
      void apiRequest<{ data: CertificateRow[] }>(
        `/api/v1/certificates?equipmentId=${equipment.id}`,
      ).then((res) => {
        if (cancelled) return;
        setTabLoading(false);
        if (!res.ok) setTabError(res.error.message);
        else setCertificates(res.data.data);
      });
    } else if (tab === 'investigations' && canReadInvestigations) {
      void apiRequest<{ data: (InvestigationRow & { equipmentId: string })[] }>(
        '/api/v1/investigations',
      ).then((res) => {
        if (cancelled) return;
        setTabLoading(false);
        if (!res.ok) setTabError(res.error.message);
        else setInvestigations(res.data.data.filter((r) => r.equipmentId === equipment.id));
      });
    }
    return () => {
      cancelled = true;
    };
  }, [tab, equipment.id, canReadInvestigations]);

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

  async function executeRetire() {
    setRetiring(true);
    setError(null);
    const res = await apiRequest(`/api/v1/equipment/${equipment.id}/retire`, {
      method: 'POST',
      body: { reason: retireReason.trim() },
    });
    setRetiring(false);
    setRetireReauthOpen(false);
    setRetireDialogOpen(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setRetireReason('');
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

  function handleTabKeyDown(event: React.KeyboardEvent, idx: number) {
    let nextIdx: number | null = null;
    if (event.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
    else if (event.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
    else if (event.key === 'Home') nextIdx = 0;
    else if (event.key === 'End') nextIdx = tabs.length - 1;
    if (nextIdx === null) return;
    event.preventDefault();
    const target = tabs[nextIdx];
    if (!target) return;
    selectTab(target.key);
    tabRefs.current[target.key]?.focus();
  }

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
          {canRecordCalibration && !equipment.retiredAt ? (
            <Link
              href={`/equipment/${equipment.id}/calibrations/new`}
              className={buttonClasses('primary')}
            >
              Record calibration
            </Link>
          ) : null}
          {canCreateMaintenance && !equipment.retiredAt ? (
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
          {canDelete && !equipment.retiredAt ? (
            <button
              type="button"
              onClick={() => setRetireDialogOpen(true)}
              className={buttonClasses('secondary')}
            >
              <Archive size={15} aria-hidden="true" />
              Retire
            </button>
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

      {equipment.retiredAt ? (
        <div
          role="alert"
          className="bg-status-out-bg text-status-out flex items-start gap-3 rounded-(--radius-card) border border-current/20 p-4 text-sm font-medium"
        >
          <Archive size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div>
            <strong>
              Retired instrument ({formatDate(new Date(equipment.retiredAt), timeZone)}):
            </strong>{' '}
            {equipment.retirementReason ?? 'Withdrawn from active calibration inventory.'}
          </div>
        </div>
      ) : null}

      {equipment.currentStatus === 'OUT_OF_SERVICE' && !equipment.retiredAt ? (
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
        {tabs.map((t, idx) => (
          <button
            key={t.key}
            ref={(el) => {
              tabRefs.current[t.key] = el;
            }}
            id={`tab-${t.key}`}
            role="tab"
            type="button"
            tabIndex={tab === t.key ? 0 : -1}
            aria-controls={`panel-${t.key}`}
            aria-selected={tab === t.key}
            onClick={() => selectTab(t.key)}
            onKeyDown={(e) => handleTabKeyDown(e, idx)}
            className={`border-b-2 px-4 py-2.5 text-sm font-medium whitespace-nowrap transition-colors duration-150 ${
              tab === t.key
                ? 'border-royal text-royal-strong'
                : 'text-muted hover:text-navy border-transparent'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'overview' ? (
        <div
          id="panel-overview"
          role="tabpanel"
          aria-labelledby="tab-overview"
          className="flex flex-col gap-5"
        >
          <div className="border-border shadow-card grid gap-6 rounded-(--radius-card) border bg-white p-6 md:grid-cols-2">
            <dl className="grid grid-cols-[160px_1fr] gap-y-3 text-sm">
              <dt className="text-muted">Category</dt>
              <dd className="text-navy font-medium">{equipment.categoryName}</dd>
              <dt className="text-muted">Manufacturer</dt>
              <dd className="text-navy font-medium">{equipment.manufacturer}</dd>
              <dt className="text-muted">Model</dt>
              <dd className="text-navy font-medium">{equipment.model}</dd>
              <dt className="text-muted">Serial number</dt>
              <dd className="text-navy font-mono text-xs font-medium">{equipment.serialNumber}</dd>
              <dt className="text-muted">Owner / Custodian</dt>
              <dd className="text-navy font-medium">
                {equipment.ownerUserName ?? '—'} / {equipment.custodianUserName ?? '—'}
              </dd>
              <dt className="text-muted">Measurement range</dt>
              <dd className="text-navy font-medium">{equipment.measurementRange ?? '—'}</dd>
              <dt className="text-muted">Resolution</dt>
              <dd className="text-navy font-medium">{equipment.resolution ?? '—'}</dd>
              <dt className="text-muted">Accuracy spec</dt>
              <dd className="text-navy font-medium">{equipment.accuracySpec ?? '—'}</dd>
            </dl>
            <dl className="grid grid-cols-[160px_1fr] gap-y-3 text-sm">
              <dt className="text-muted">Calibration required</dt>
              <dd className="text-navy font-medium">
                {equipment.calibrationRequired ? 'Yes' : 'No'}
              </dd>
              <dt className="text-muted">Workflow mode</dt>
              <dd className="text-navy font-medium">
                {WORKFLOW_MODE_LABELS[equipment.calibrationWorkflowMode]}
              </dd>
              <dt className="text-muted">Interval</dt>
              <dd className="text-navy font-medium tabular-nums">
                {equipment.calibrationIntervalDays
                  ? `${equipment.calibrationIntervalDays.toLocaleString('en-US')} days`
                  : '—'}
              </dd>
              <dt className="text-muted">Purchase date</dt>
              <dd className="text-navy font-medium">
                {equipment.purchaseDate ? formatCalendarDate(equipment.purchaseDate) : '—'}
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

          <div className="grid gap-5 lg:grid-cols-2">
            <EquipmentQrLabel
              equipmentId={equipment.id}
              equipmentCode={equipment.equipmentCode}
              name={equipment.name}
              serialNumber={equipment.serialNumber}
              lastCalibrationDate={equipment.lastCalibrationDate}
              nextDueDate={equipment.nextDueDate}
              currentStatus={equipment.currentStatus}
              restrictedUse={equipment.restrictedUse}
            />
            {equipment.calibrationRequired ? <IlacG24Advisor equipmentId={equipment.id} /> : null}
          </div>
        </div>
      ) : null}

      {tab !== 'overview' && tabLoading ? (
        <div
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className="border-border shadow-card animate-pulse space-y-3 rounded-(--radius-card) border bg-white p-6"
          aria-busy="true"
        >
          <div className="bg-bg h-5 w-40 rounded" />
          <div className="bg-bg h-10 w-full rounded" />
          <div className="bg-bg h-10 w-full rounded" />
        </div>
      ) : null}

      {tab !== 'overview' && !tabLoading && tabError ? (
        <div
          id={`panel-${tab}`}
          role="tabpanel"
          aria-labelledby={`tab-${tab}`}
          className="border-border rounded-(--radius-card) border bg-white p-6"
        >
          <p role="alert" className="text-status-overdue text-sm font-medium">
            {tabError}
          </p>
        </div>
      ) : null}

      {tab === 'calibrations' && !tabLoading && !tabError ? (
        <div
          id="panel-calibrations"
          role="tabpanel"
          aria-labelledby="tab-calibrations"
          className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
        >
          <table className="w-full text-left text-sm">
            <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Performed on</th>
                <th className="px-4 py-3 font-medium">Result</th>
                <th className="px-4 py-3 font-medium">Next due</th>
                <th className="px-4 py-3 font-medium">Performed by</th>
                <th className="px-4 py-3 font-medium">Certificate</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {calibrations.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted px-4 py-8 text-center">
                    No calibration records yet.
                  </td>
                </tr>
              ) : (
                calibrations.map((c) => (
                  <tr key={c.id} className={c.supersededByRecordId ? 'opacity-60' : undefined}>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link
                        href={`/calibrations/${c.id}`}
                        className="text-royal-strong font-medium hover:underline"
                      >
                        {formatCalendarDate(c.performedOn)}
                      </Link>
                      {c.supersededByRecordId ? (
                        <span className="text-muted ms-2 text-xs">(Superseded)</span>
                      ) : null}
                    </td>
                    <td className="text-navy px-4 py-3 font-medium">
                      {c.result.replace(/_/g, ' ')}
                    </td>
                    <td className="text-navy px-4 py-3 whitespace-nowrap">
                      {c.nextDueDate ? formatCalendarDate(c.nextDueDate) : '—'}
                    </td>
                    <td className="text-muted px-4 py-3">{c.performedByName}</td>
                    <td className="px-4 py-3">
                      {c.certificateId ? (
                        c.certificateWithdrawn ? (
                          <span className="text-status-due text-xs font-medium">
                            Certificate withdrawn
                          </span>
                        ) : (
                          <a
                            href={`/api/v1/certificates/${c.certificateId}/download`}
                            className="text-royal-strong text-xs font-medium hover:underline"
                          >
                            {c.certificateFilename}
                          </a>
                        )
                      ) : (
                        <span className="text-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'maintenance' && !tabLoading && !tabError ? (
        <div
          id="panel-maintenance"
          role="tabpanel"
          aria-labelledby="tab-maintenance"
          className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
        >
          <table className="w-full text-left text-sm">
            <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Title</th>
                <th className="px-4 py-3 font-medium">Type</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Started</th>
                <th className="px-4 py-3 font-medium">Completed</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {maintenance.length === 0 ? (
                <tr>
                  <td colSpan={5} className="text-muted px-4 py-8 text-center">
                    No maintenance records yet.
                  </td>
                </tr>
              ) : (
                maintenance.map((m) => (
                  <tr key={m.id}>
                    <td className="px-4 py-3">
                      <Link
                        href={`/maintenance/${m.id}`}
                        className="text-royal-strong font-medium hover:underline"
                      >
                        {m.title}
                      </Link>
                    </td>
                    <td className="text-navy px-4 py-3">{m.maintenanceType}</td>
                    <td className="text-navy px-4 py-3 font-medium">{m.completionStatus}</td>
                    <td className="text-muted px-4 py-3 whitespace-nowrap">
                      {formatCalendarDate(m.startedOn)}
                    </td>
                    <td className="text-muted px-4 py-3 whitespace-nowrap">
                      {m.completedOn ? formatCalendarDate(m.completedOn) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'certificates' && !tabLoading && !tabError ? (
        <div
          id="panel-certificates"
          role="tabpanel"
          aria-labelledby="tab-certificates"
          className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
        >
          <table className="w-full text-left text-sm">
            <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Filename</th>
                <th className="px-4 py-3 font-medium">Size</th>
                <th className="px-4 py-3 font-medium">Uploaded</th>
                <th className="px-4 py-3 text-right font-medium">Download</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {certificates.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-muted px-4 py-8 text-center">
                    No certificates linked directly to this instrument yet.
                  </td>
                </tr>
              ) : (
                certificates.map((cert) => (
                  <tr key={cert.id}>
                    <td className="text-navy px-4 py-3 font-medium">{cert.originalFilename}</td>
                    <td className="text-muted px-4 py-3 tabular-nums">
                      {Math.max(1, Math.round(cert.sizeBytes / 1024)).toLocaleString('en-US')} KB
                    </td>
                    <td className="text-muted px-4 py-3 whitespace-nowrap">
                      {formatDate(new Date(cert.uploadedAt), timeZone)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <a
                        href={`/api/v1/certificates/${cert.id}/download`}
                        className={buttonClasses('secondary')}
                      >
                        <Download size={14} aria-hidden="true" />
                        Download
                      </a>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      {tab === 'history' && !tabLoading && !tabError ? (
        <div
          id="panel-history"
          role="tabpanel"
          aria-labelledby="tab-history"
          className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
        >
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

      {tab === 'investigations' && canReadInvestigations && !tabLoading && !tabError ? (
        <div
          id="panel-investigations"
          role="tabpanel"
          aria-labelledby="tab-investigations"
          className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
        >
          <table className="w-full text-left text-sm">
            <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
              <tr>
                <th className="px-4 py-3 font-medium">Opened</th>
                <th className="px-4 py-3 font-medium">Trigger</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3 font-medium">Decision</th>
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {investigations.length === 0 ? (
                <tr>
                  <td colSpan={4} className="text-muted px-4 py-8 text-center">
                    No investigations for this instrument.
                  </td>
                </tr>
              ) : (
                investigations.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <Link
                        href={`/investigations/${inv.id}`}
                        className="text-royal-strong font-medium hover:underline"
                      >
                        {formatDate(new Date(inv.openedAt), timeZone)}
                      </Link>
                    </td>
                    <td className="text-navy px-4 py-3">{inv.triggerResult.replace(/_/g, ' ')}</td>
                    <td className="text-navy px-4 py-3 font-medium">{inv.status}</td>
                    <td className="text-muted px-4 py-3">
                      {inv.decision ? inv.decision.replace(/_/g, ' ') : 'Pending'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : null}

      <dialog
        ref={retireRef}
        aria-labelledby={retireTitleId}
        onCancel={(event) => {
          event.preventDefault();
          if (!retiring) setRetireDialogOpen(false);
        }}
        className="sheet border-border m-auto w-[min(28rem,calc(100vw-2rem))] rounded-(--radius-card) border bg-white p-6 text-left shadow-lg"
      >
        <h2 id={retireTitleId} className="text-navy text-lg font-semibold">
          Retire equipment {equipment.equipmentCode}?
        </h2>
        <p className="text-muted mt-1 text-sm">
          Places the instrument Out of Service permanently in inventory history while preserving all
          calibration and traceability records.
        </p>
        <div className="mt-4">
          <FormField id="retire-reason" label="Retirement reason" required>
            <textarea
              id="retire-reason"
              value={retireReason}
              onChange={(e) => setRetireReason(e.target.value)}
              placeholder="Document decommissioning justification (minimum 5 characters)…"
              className={textareaClasses}
              required
            />
          </FormField>
        </div>
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            disabled={retiring}
            onClick={() => setRetireDialogOpen(false)}
            className={buttonClasses('secondary')}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={retiring || retireReason.trim().length < 5}
            onClick={() => {
              setRetireDialogOpen(false);
              setRetireReauthOpen(true);
            }}
            className={buttonClasses('destructive')}
          >
            Continue to verification
          </button>
        </div>
      </dialog>

      <ReauthDialog
        open={retireReauthOpen}
        actionLabel={`retire instrument ${equipment.equipmentCode}`}
        onVerified={executeRetire}
        onCancel={() => setRetireReauthOpen(false)}
      />

      <ConfirmDialog
        open={confirmOpen}
        title="Delete equipment?"
        description={`Soft-delete ${equipment.equipmentCode}. Its equipment code remains reserved. Deletion is blocked while an investigation or maintenance record is open.`}
        confirmLabel="Delete"
        busy={deleting}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
