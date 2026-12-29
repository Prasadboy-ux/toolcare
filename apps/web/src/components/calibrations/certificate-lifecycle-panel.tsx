'use client';

import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import {
  FormField,
  inputClasses,
  selectClasses,
  textareaClasses,
} from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';

export type GeneratedCertificateStatus =
  'DRAFT' | 'REVIEWED' | 'APPROVED' | 'ISSUED' | 'WITHDRAWN' | 'SUPERSEDED';

export interface GeneratedCertificateRow {
  readonly id: string;
  readonly certificateNumber: string;
  readonly revision: number;
  readonly status: GeneratedCertificateStatus;
  readonly snapshotSha256: string;
  readonly pdfFilename: string;
  readonly preparedByName: string;
  readonly reviewedByName: string | null;
  readonly approvedByName: string | null;
  readonly issuedByName: string | null;
  readonly issuedAt: string | null;
  readonly withdrawnAt: string | null;
  readonly withdrawalReason: string | null;
  readonly supersedesCertificateId: string | null;
  readonly reissueReason: string | null;
}

interface PendingAction {
  readonly label: string;
  readonly endpoint: string;
  readonly body: Record<string, unknown>;
}

const STATUS_CLASSES: Record<GeneratedCertificateStatus, string> = {
  DRAFT: 'bg-status-due-bg text-status-due',
  REVIEWED: 'bg-status-due-bg text-status-due',
  APPROVED: 'bg-status-available-bg text-status-available',
  ISSUED: 'bg-status-available-bg text-status-available',
  WITHDRAWN: 'bg-status-overdue-bg text-status-overdue',
  SUPERSEDED: 'bg-status-overdue-bg text-status-overdue',
};

export function CertificateLifecyclePanel({
  calibrationRecordId,
  initialCertificates,
  canDraft,
  canReview,
  canApprove,
  canIssue,
  canWithdraw,
  hasConformityEvaluation,
}: {
  calibrationRecordId: string;
  initialCertificates: GeneratedCertificateRow[];
  canDraft: boolean;
  canReview: boolean;
  canApprove: boolean;
  canIssue: boolean;
  canWithdraw: boolean;
  hasConformityEvaluation: boolean;
}) {
  const [certificates, setCertificates] = useState(initialCertificates);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [includeConformityStatement, setIncludeConformityStatement] =
    useState(hasConformityEvaluation);
  const [supersedesCertificateId, setSupersedesCertificateId] = useState('');
  const [reissueReason, setReissueReason] = useState('');
  const [notes, setNotes] = useState('');
  const [pending, setPending] = useState<PendingAction | null>(null);

  async function reload() {
    const res = await apiRequest<{ data: GeneratedCertificateRow[] }>(
      `/api/v1/generated-certificates?calibrationRecordId=${calibrationRecordId}`,
    );
    if (res.ok) setCertificates(res.data.data);
  }

  async function execute(action: PendingAction) {
    setBusy(true);
    setError(null);
    const res = await apiRequest(action.endpoint, { method: 'POST', body: action.body });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotes('');
    setReissueReason('');
    await reload();
  }

  async function createDraft(e: React.FormEvent) {
    e.preventDefault();
    await execute({
      label: 'create a certificate draft',
      endpoint: '/api/v1/generated-certificates',
      body: {
        calibrationRecordId,
        includeConformityStatement,
        supersedesCertificateId: supersedesCertificateId || null,
        reissueReason: reissueReason.trim() || null,
      },
    });
  }

  function stage(action: PendingAction) {
    setError(null);
    setPending(action);
  }

  const reissueCandidates = certificates.filter(
    (c) => c.status === 'ISSUED' || c.status === 'WITHDRAWN',
  );

  return (
    <section
      aria-label="Generated calibration certificates"
      className="border-border shadow-card flex max-w-4xl flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
    >
      <div>
        <h2 className="text-navy text-base font-semibold">
          Controlled calibration certificates (ISO/IEC 17025 7.8)
        </h2>
        <p className="text-muted text-xs">
          Drafts do not authorize use. Only independently reviewed, approved and issued certificates
          with an immutable snapshot and PDF hash are valid; withdrawn or superseded certificates
          cannot be downloaded.
        </p>
      </div>

      {error ? (
        <p role="alert" className="text-status-overdue text-xs font-medium">
          {error}
        </p>
      ) : null}

      {canDraft ? (
        <form
          onSubmit={(e) => void createDraft(e)}
          className="bg-bg grid gap-3 rounded-lg p-4 sm:grid-cols-3"
        >
          <label className="text-navy flex items-center gap-2 text-xs sm:col-span-3">
            <input
              type="checkbox"
              checked={includeConformityStatement}
              onChange={(e) => setIncludeConformityStatement(e.target.checked)}
            />
            Include ILAC G8 statement of conformity (requires a stored independent evaluation)
          </label>
          <FormField id="cert-reissue" label="Reissue predecessor">
            <select
              id="cert-reissue"
              value={supersedesCertificateId}
              onChange={(e) => setSupersedesCertificateId(e.target.value)}
              className={selectClasses}
            >
              <option value="">New certificate</option>
              {reissueCandidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.certificateNumber} (rev {c.revision}, {c.status})
                </option>
              ))}
            </select>
          </FormField>
          <FormField
            id="cert-reissue-reason"
            label="Reissue reason"
            required={Boolean(supersedesCertificateId)}
          >
            <input
              id="cert-reissue-reason"
              type="text"
              value={reissueReason}
              onChange={(e) => setReissueReason(e.target.value)}
              className={inputClasses}
              required={Boolean(supersedesCertificateId)}
            />
          </FormField>
          <div className="flex items-end justify-end">
            <button type="submit" disabled={busy} className={buttonClasses('primary')}>
              {busy ? 'Working…' : 'Create certificate draft'}
            </button>
          </div>
        </form>
      ) : null}

      {canReview || canApprove || canIssue || canWithdraw ? (
        <FormField id="cert-action-notes" label="Review / approval / withdrawal justification">
          <textarea
            id="cert-action-notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className={textareaClasses}
            placeholder="Document the technical or authorization justification"
          />
        </FormField>
      ) : null}

      {certificates.length === 0 ? (
        <p className="text-muted text-xs">
          No generated certificate has been drafted for this record.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {certificates.map((c) => (
            <li key={c.id} className="border-border rounded-lg border p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className={`${STATUS_CLASSES[c.status]} rounded px-2 py-0.5 font-semibold`}>
                  {c.status}
                </span>
                <span className="text-navy font-mono font-semibold">
                  {c.certificateNumber} · rev {c.revision}
                </span>
                <span
                  className="text-muted font-mono"
                  title={`Snapshot SHA-256: ${c.snapshotSha256}`}
                >
                  snapshot {c.snapshotSha256.slice(0, 12)}…
                </span>
                {c.status !== 'WITHDRAWN' && c.status !== 'SUPERSEDED' ? (
                  <a
                    href={`/api/v1/generated-certificates/${c.id}/pdf`}
                    className="text-royal-strong font-medium hover:underline"
                  >
                    Download PDF
                  </a>
                ) : null}
              </div>
              <p className="text-muted mt-1">
                Prepared by {c.preparedByName}
                {c.reviewedByName ? ` · Reviewed by ${c.reviewedByName}` : ''}
                {c.approvedByName ? ` · Approved by ${c.approvedByName}` : ''}
                {c.issuedByName ? ` · Issued by ${c.issuedByName}` : ''}
              </p>
              {c.reissueReason ? (
                <p className="text-muted mt-1">Reissue reason: {c.reissueReason}</p>
              ) : null}
              {c.withdrawalReason ? (
                <p className="text-status-overdue mt-1">Withdrawal reason: {c.withdrawalReason}</p>
              ) : null}

              <div className="mt-2 flex flex-wrap gap-2">
                {canReview && c.status === 'DRAFT' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      stage({
                        label: 'review this certificate draft',
                        endpoint: `/api/v1/generated-certificates/${c.id}/review`,
                        body: { notes: notes.trim() || null },
                      })
                    }
                    className={buttonClasses('secondary')}
                  >
                    Review draft
                  </button>
                ) : null}
                {canApprove && c.status === 'REVIEWED' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      stage({
                        label: 'approve this certificate',
                        endpoint: `/api/v1/generated-certificates/${c.id}/approve`,
                        body: { notes: notes.trim() || null },
                      })
                    }
                    className={buttonClasses('secondary')}
                  >
                    Approve
                  </button>
                ) : null}
                {canIssue && c.status === 'APPROVED' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      stage({
                        label: 'issue this certificate',
                        endpoint: `/api/v1/generated-certificates/${c.id}/issue`,
                        body: {},
                      })
                    }
                    className={buttonClasses('primary')}
                  >
                    Issue certificate
                  </button>
                ) : null}
                {canWithdraw && c.status === 'ISSUED' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      stage({
                        label: 'withdraw this certificate',
                        endpoint: `/api/v1/generated-certificates/${c.id}/withdraw`,
                        body: { reason: notes.trim() },
                      })
                    }
                    className={buttonClasses('secondary')}
                  >
                    Withdraw
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      )}

      <ReauthDialog
        open={pending !== null}
        actionLabel={pending?.label ?? 'continue'}
        onCancel={() => setPending(null)}
        onVerified={() => {
          const action = pending;
          setPending(null);
          if (action) void execute(action);
        }}
      />
    </section>
  );
}
