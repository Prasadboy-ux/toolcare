'use client';

import { CheckCircle2, Download, FileCheck2, Lock, Plus, ShieldOff, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import {
  CONTROLLED_DOC_TYPES,
  formatDate,
  type ControlledDocType,
  type DocumentRevisionStatus,
} from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import {
  FormField,
  inputClasses,
  selectClasses,
  textareaClasses,
} from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';

export interface ControlledRevisionRow {
  id: string;
  revisionNumber: number;
  status: DocumentRevisionStatus;
  summaryOfChanges: string;
  originalFilename: string | null;
  sha256: string | null;
  sizeBytes: number | null;
  distributedToRoles: string[];
  draftedByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
  createdAt: string;
}

export interface ControlledDocumentRow {
  id: string;
  docCode: string;
  title: string;
  docType: ControlledDocType;
  departmentName: string | null;
  ownerName: string;
  isConfidential: boolean;
  retentionYears: number;
  currentRevisionId: string | null;
  isObsolete: boolean;
  obsoletedAt: string | null;
  revisions: ControlledRevisionRow[];
}

export function ControlledDocumentsClient({
  initialDocs,
  canCreate,
  canApprove,
  timeZone,
}: {
  initialDocs: ControlledDocumentRow[];
  canCreate: boolean;
  canApprove: boolean;
  timeZone: string;
}) {
  const [docs, setDocs] = useState(initialDocs);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const fileRef = useRef<HTMLInputElement>(null);
  const revFileRef = useRef<HTMLInputElement>(null);

  const [showNew, setShowNew] = useState(false);
  const [docCode, setDocCode] = useState('');
  const [title, setTitle] = useState('');
  const [docType, setDocType] = useState<ControlledDocType>('SOP');
  const [isConfidential, setIsConfidential] = useState(false);
  const [retentionYears, setRetentionYears] = useState('7');
  const [summaryOfChanges, setSummaryOfChanges] = useState('Initial controlled release');

  const [revTargetDoc, setRevTargetDoc] = useState<ControlledDocumentRow | null>(null);
  const [revSummary, setRevSummary] = useState('');

  const [pendingAction, setPendingAction] = useState<{
    docId: string;
    revisionId: string;
    action: 'APPROVE' | 'OBSOLETE';
  } | null>(null);

  async function reload() {
    const res = await apiRequest<{ data: ControlledDocumentRow[] }>('/api/v1/documents/controlled');
    if (res.ok) setDocs(res.data.data);
  }

  async function handleCreateDoc(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const fd = new FormData();
    fd.append('docCode', docCode.trim());
    fd.append('title', title.trim());
    fd.append('docType', docType);
    fd.append('isConfidential', String(isConfidential));
    fd.append('retentionYears', retentionYears);
    fd.append('summaryOfChanges', summaryOfChanges.trim());
    const file = fileRef.current?.files?.[0];
    if (file) fd.append('file', file);

    const res = await apiRequest<{ data: { id: string } }>('/api/v1/documents/controlled', {
      method: 'POST',
      body: fd,
    });
    setBusy(false);
    if (!res.ok) {
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setMessage({ ok: true, text: `Controlled document ${docCode.trim().toUpperCase()} created.` });
    setShowNew(false);
    setDocCode('');
    setTitle('');
    await reload();
  }

  async function handleAddRevision(e: React.FormEvent) {
    e.preventDefault();
    if (!revTargetDoc) return;
    setBusy(true);
    setMessage(null);
    const fd = new FormData();
    fd.append('summaryOfChanges', revSummary.trim());
    const file = revFileRef.current?.files?.[0];
    if (file) fd.append('file', file);

    const res = await apiRequest(`/api/v1/documents/controlled/${revTargetDoc.id}/revisions`, {
      method: 'POST',
      body: fd,
    });
    setBusy(false);
    if (!res.ok) {
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setMessage({ ok: true, text: `New revision added to ${revTargetDoc.docCode}.` });
    setRevTargetDoc(null);
    setRevSummary('');
    await reload();
  }

  async function handleRevisionAction(
    docId: string,
    revisionId: string,
    action: 'APPROVE' | 'OBSOLETE',
  ) {
    setBusy(true);
    setMessage(null);
    const res = await apiRequest(`/api/v1/documents/controlled/${docId}/revisions`, {
      method: 'PATCH',
      body: { revisionId, action },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setPendingAction({ docId, revisionId, action });
        return;
      }
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setPendingAction(null);
    setMessage({
      ok: true,
      text: action === 'APPROVE' ? 'Revision approved and locked.' : 'Revision marked obsolete.',
    });
    await reload();
  }

  const activeApproved = docs.filter(
    (d) => !d.isObsolete && d.revisions.some((r) => r.status === 'APPROVED'),
  ).length;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Controlled documents</p>
          <p className="text-navy mt-1 text-2xl font-semibold tabular-nums">
            {docs.length.toLocaleString('en-US')}
          </p>
        </div>
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Approved in-effect SOPs &amp; records</p>
          <p className="text-status-ok mt-1 text-2xl font-semibold tabular-nums">
            {activeApproved.toLocaleString('en-US')}
          </p>
        </div>
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Obsolete documents</p>
          <p className="text-muted mt-1 text-2xl font-semibold tabular-nums">
            {docs.filter((d) => d.isObsolete).length.toLocaleString('en-US')}
          </p>
        </div>
      </div>

      {message ? (
        <div
          role="alert"
          className={`rounded-lg p-3 text-sm font-medium ${
            message.ok
              ? 'bg-status-available-bg text-status-available'
              : 'bg-status-overdue-bg text-status-overdue'
          }`}
        >
          {message.text}
        </div>
      ) : null}

      <div className="flex justify-end">
        {canCreate ? (
          <button
            type="button"
            onClick={() => setShowNew((v) => !v)}
            className={buttonClasses('primary')}
          >
            <Plus size={16} aria-hidden="true" />
            New controlled document
          </button>
        ) : null}
      </div>

      {showNew ? (
        <form
          onSubmit={(e) => void handleCreateDoc(e)}
          className="border-border shadow-card grid gap-4 rounded-(--radius-card) border bg-white p-5 sm:grid-cols-3"
        >
          <h2 className="text-navy text-base font-semibold sm:col-span-3">
            Register controlled document (ISO 8.2 / 8.3 / 8.4)
          </h2>
          <FormField id="cd-code" label="Document code" required>
            <input
              id="cd-code"
              type="text"
              value={docCode}
              onChange={(e) => setDocCode(e.target.value)}
              placeholder="SOP-CAL-001"
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="cd-title" label="Document title" required className="sm:col-span-2">
            <input
              id="cd-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="cd-type" label="Document type" required>
            <select
              id="cd-type"
              value={docType}
              onChange={(e) => setDocType(e.target.value as ControlledDocType)}
              className={selectClasses}
            >
              {CONTROLLED_DOC_TYPES.map((dt) => (
                <option key={dt} value={dt}>
                  {dt.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="cd-ret" label="Retention policy (years)" required>
            <input
              id="cd-ret"
              type="number"
              min="1"
              max="50"
              value={retentionYears}
              onChange={(e) => setRetentionYears(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="cd-file" label="Controlled file (PDF/PNG/JPEG, optional)">
            <input
              id="cd-file"
              ref={fileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className={inputClasses}
            />
          </FormField>
          <FormField id="cd-sum" label="Summary of changes" className="sm:col-span-3" required>
            <textarea
              id="cd-sum"
              value={summaryOfChanges}
              onChange={(e) => setSummaryOfChanges(e.target.value)}
              className={textareaClasses}
              required
            />
          </FormField>
          <label className="text-navy flex items-center gap-2 text-sm sm:col-span-3">
            <input
              type="checkbox"
              checked={isConfidential}
              onChange={(e) => setIsConfidential(e.target.checked)}
            />
            Mark confidential (restrict controlled distribution per ISO 4.2)
          </label>
          <div className="flex justify-end gap-2 sm:col-span-3">
            <button
              type="button"
              onClick={() => setShowNew(false)}
              className={buttonClasses('secondary')}
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className={buttonClasses('primary')}>
              Create document
            </button>
          </div>
        </form>
      ) : null}

      {revTargetDoc ? (
        <form
          onSubmit={(e) => void handleAddRevision(e)}
          className="border-royal/40 shadow-card grid gap-4 rounded-(--radius-card) border bg-white p-5"
        >
          <h2 className="text-navy text-base font-semibold">
            Draft new revision for {revTargetDoc.docCode}
          </h2>
          <FormField id="rv-sum" label="Summary of changes" required>
            <textarea
              id="rv-sum"
              value={revSummary}
              onChange={(e) => setRevSummary(e.target.value)}
              className={textareaClasses}
              required
            />
          </FormField>
          <FormField id="rv-file" label="Updated document file (optional)">
            <input
              id="rv-file"
              ref={revFileRef}
              type="file"
              accept=".pdf,.jpg,.jpeg,.png"
              className={inputClasses}
            />
          </FormField>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRevTargetDoc(null)}
              className={buttonClasses('secondary')}
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className={buttonClasses('primary')}>
              <Upload size={14} aria-hidden="true" />
              Save revision
            </button>
          </div>
        </form>
      ) : null}

      {docs.length === 0 ? (
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-8 text-center">
          <FileCheck2 size={24} className="text-muted mx-auto mb-2" aria-hidden="true" />
          <p className="text-muted text-sm">
            No controlled SOPs, procedures, or quality manual documents uploaded yet.
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          {docs.map((d) => (
            <article
              key={d.id}
              className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-navy font-mono text-xs font-semibold">{d.docCode}</span>
                    <span className="bg-bg text-navy rounded px-2 py-0.5 text-xs font-semibold">
                      {d.docType.replace(/_/g, ' ')}
                    </span>
                    {d.isConfidential ? (
                      <span className="bg-status-due-bg text-status-due inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold">
                        <Lock size={11} aria-hidden="true" /> Confidential
                      </span>
                    ) : null}
                    {d.isObsolete ? (
                      <span className="bg-bg text-muted rounded-full px-2 py-0.5 text-xs font-semibold">
                        OBSOLETE
                      </span>
                    ) : null}
                  </div>
                  <h3 className="text-navy mt-1 text-base font-semibold">{d.title}</h3>
                  <p className="text-muted text-xs">
                    Owner: {d.ownerName} · Retention: {d.retentionYears} years
                  </p>
                </div>

                {canCreate ? (
                  <button
                    type="button"
                    onClick={() => setRevTargetDoc(d)}
                    className={buttonClasses('secondary')}
                  >
                    <Plus size={14} aria-hidden="true" />
                    New revision
                  </button>
                ) : null}
              </div>

              <div className="flex flex-col gap-2">
                {d.revisions.map((r) => (
                  <div
                    key={r.id}
                    className="border-border bg-bg/40 flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs"
                  >
                    <div className="min-w-0">
                      <span className="text-navy font-semibold">
                        Rev {r.revisionNumber} ·{' '}
                        <span
                          className={
                            r.status === 'APPROVED'
                              ? 'text-status-available'
                              : r.status === 'OBSOLETE'
                                ? 'text-muted'
                                : 'text-status-due'
                          }
                        >
                          {r.status}
                        </span>
                      </span>
                      <p className="text-muted">{r.summaryOfChanges}</p>
                      <p className="text-muted text-[11px]">
                        Drafted by {r.draftedByName} on{' '}
                        {formatDate(new Date(r.createdAt), timeZone)}
                        {r.approvedByName ? ` · Approved by ${r.approvedByName}` : ''}
                        {r.sha256 ? ` · SHA-256: ${r.sha256.slice(0, 16)}…` : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {r.originalFilename ? (
                        <a
                          href={`/api/v1/documents/controlled/revisions/${r.id}/download`}
                          className={buttonClasses('secondary')}
                        >
                          <Download size={13} aria-hidden="true" />
                          Download
                        </a>
                      ) : null}
                      {canApprove && r.status === 'DRAFT' ? (
                        <button
                          type="button"
                          onClick={() => void handleRevisionAction(d.id, r.id, 'APPROVE')}
                          className={buttonClasses('primary')}
                        >
                          <CheckCircle2 size={13} aria-hidden="true" />
                          Approve
                        </button>
                      ) : null}
                      {canApprove && r.status === 'APPROVED' ? (
                        <button
                          type="button"
                          onClick={() => void handleRevisionAction(d.id, r.id, 'OBSOLETE')}
                          className={buttonClasses('destructive')}
                        >
                          <ShieldOff size={13} aria-hidden="true" />
                          Mark obsolete
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            </article>
          ))}
        </div>
      )}

      <ReauthDialog
        open={pendingAction !== null}
        actionLabel={
          pendingAction?.action === 'APPROVE'
            ? 'approve controlled document revision'
            : 'mark controlled document revision obsolete'
        }
        onVerified={async () => {
          if (pendingAction) {
            await handleRevisionAction(
              pendingAction.docId,
              pendingAction.revisionId,
              pendingAction.action,
            );
          }
        }}
        onCancel={() => setPendingAction(null)}
      />
    </div>
  );
}
