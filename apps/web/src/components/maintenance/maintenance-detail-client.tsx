'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { formatCalendarDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import {
  FormField,
  inputClasses,
  selectClasses,
  textareaClasses,
} from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';
import type { MaintenanceRecordDto } from '@/server/maintenance-service';

interface MaintenanceDetailClientProps {
  initial: MaintenanceRecordDto;
  canUpdate: boolean;
  canComplete: boolean;
  defaultDate: string;
  certificates: { id: string; originalFilename: string }[];
}

export function MaintenanceDetailClient({
  initial,
  canUpdate,
  canComplete,
  defaultDate,
  certificates,
}: MaintenanceDetailClientProps) {
  const router = useRouter();
  const [record, setRecord] = useState(initial);
  const [findings, setFindings] = useState(initial.findings ?? '');
  const [certificateId, setCertificateId] = useState(initial.certificateId ?? '');
  const [completedOn, setCompletedOn] = useState(defaultDate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const isOpen = record.completionStatus === 'OPEN';

  async function handleSave() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest<{ data: MaintenanceRecordDto }>(
      `/api/v1/maintenance/${record.id}`,
      {
        method: 'PATCH',
        body: { findings: findings.trim() || null, certificateId: certificateId || null },
      },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setRecord(res.data.data);
    setNotice('Maintenance record updated.');
  }

  async function handleComplete() {
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest<{ data: MaintenanceRecordDto }>(
      `/api/v1/maintenance/${record.id}/complete`,
      {
        method: 'POST',
        body: {
          completedOn,
          findings: findings.trim() || null,
          certificateId: certificateId || null,
        },
      },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setRecord(res.data.data);
    setNotice('Maintenance completed and locked.');
    router.refresh();
  }

  async function handleCancel() {
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: MaintenanceRecordDto }>(
      `/api/v1/maintenance/${record.id}`,
      {
        method: 'PATCH',
        body: { completionStatus: 'CANCELLED' },
      },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setRecord(res.data.data);
    setNotice('Maintenance record cancelled.');
    router.refresh();
  }

  return (
    <div className="flex max-w-3xl flex-col gap-5">
      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-status-available text-sm font-medium">
          {notice}
        </p>
      ) : null}

      <div className="border-border shadow-card grid gap-4 rounded-(--radius-card) border bg-white p-6 text-sm sm:grid-cols-2">
        <div>
          <span className="text-muted block">Equipment</span>
          <span className="text-navy font-semibold">
            {record.equipmentCode} — {record.equipmentName}
          </span>
        </div>
        <div>
          <span className="text-muted block">Type / Status</span>
          <span className="text-navy font-semibold">
            {record.maintenanceType} · {record.completionStatus}
          </span>
        </div>
        <div>
          <span className="text-muted block">Started on</span>
          <span className="text-navy font-medium">{formatCalendarDate(record.startedOn)}</span>
        </div>
        <div>
          <span className="text-muted block">Completed on</span>
          <span className="text-navy font-medium">
            {record.completedOn ? formatCalendarDate(record.completedOn) : '—'}
          </span>
        </div>
        <div className="sm:col-span-2">
          <span className="text-muted block">Description</span>
          <p className="text-navy mt-1 whitespace-pre-wrap">{record.description}</p>
        </div>
        {record.certificateId ? (
          <div className="sm:col-span-2">
            <span className="text-muted block">Attached certificate</span>
            {record.certificateWithdrawn ? (
              <span className="text-status-due font-medium">Certificate withdrawn</span>
            ) : (
              <a
                href={`/api/v1/certificates/${record.certificateId}/download`}
                className="text-royal-strong font-medium hover:underline"
              >
                {record.certificateFilename}
              </a>
            )}
          </div>
        ) : null}
      </div>

      {isOpen && (canUpdate || canComplete) ? (
        <div className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-6">
          <h2 className="text-navy text-lg font-semibold">Update or complete</h2>
          <FormField id="mnt-d-findings" label="Findings">
            <textarea
              id="mnt-d-findings"
              value={findings}
              onChange={(e) => setFindings(e.target.value)}
              className={textareaClasses}
            />
          </FormField>
          <FormField id="mnt-d-cert" label="Attach certificate">
            <select
              id="mnt-d-cert"
              value={certificateId}
              onChange={(e) => setCertificateId(e.target.value)}
              className={selectClasses}
            >
              <option value="">None attached</option>
              {certificates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.originalFilename}
                </option>
              ))}
            </select>
          </FormField>
          {canComplete ? (
            <FormField id="mnt-d-date" label="Completion date">
              <input
                id="mnt-d-date"
                type="date"
                value={completedOn}
                onChange={(e) => setCompletedOn(e.target.value)}
                className={`${inputClasses} max-w-56`}
              />
            </FormField>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            {canUpdate ? (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleCancel()}
                  className={buttonClasses('destructive')}
                >
                  Cancel record
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSave()}
                  className={buttonClasses('secondary')}
                >
                  Save changes
                </button>
              </>
            ) : null}
            {canComplete ? (
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleComplete()}
                className={buttonClasses('primary')}
              >
                Mark completed
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
