'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { INVESTIGATION_DECISIONS, type InvestigationDecision } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, selectClasses, textareaClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';
import type { InvestigationDto } from '@/server/calibration-service';

interface InvestigationDetailClientProps {
  initial: InvestigationDto;
  canUpdate: boolean;
  canDecide: boolean;
  blockedByIndependence?: boolean;
}

export function InvestigationDetailClient({
  initial,
  canUpdate,
  canDecide,
  blockedByIndependence = false,
}: InvestigationDetailClientProps) {
  const router = useRouter();
  const [inv, setInv] = useState(initial);
  const [rootCause, setRootCause] = useState(initial.rootCause ?? '');
  const [impactAssessment, setImpactAssessment] = useState(initial.impactAssessment ?? '');
  const [correctiveAction, setCorrectiveAction] = useState(initial.correctiveAction ?? '');
  const [savingNotes, setSavingNotes] = useState(false);

  const [decision, setDecision] = useState<InvestigationDecision>('RELEASE_UNRESTRICTED');
  const [decisionNotes, setDecisionNotes] = useState('');
  const [restrictionText, setRestrictionText] = useState('');
  const [deciding, setDeciding] = useState(false);
  const [reauthOpen, setReauthOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  async function saveNotes(event: React.FormEvent) {
    event.preventDefault();
    setSavingNotes(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest<{ data: InvestigationDto }>(`/api/v1/investigations/${inv.id}`, {
      method: 'PATCH',
      body: { rootCause, impactAssessment, correctiveAction },
    });
    setSavingNotes(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setInv(res.data.data);
    setNotice('Investigation notes saved.');
  }

  async function submitDecision() {
    setError(null);
    setNotice(null);
    if (!decisionNotes.trim()) {
      setError('Decision notes are required.');
      return;
    }
    if (decision === 'RELEASE_RESTRICTED' && !restrictionText.trim()) {
      setError('Restriction text is required for restricted release.');
      return;
    }
    setDeciding(true);
    const res = await apiRequest<{ data: InvestigationDto }>(
      `/api/v1/investigations/${inv.id}/decision`,
      {
        method: 'POST',
        body: {
          decision,
          decisionNotes: decisionNotes.trim(),
          restrictionText: decision === 'RELEASE_RESTRICTED' ? restrictionText.trim() : null,
        },
      },
    );
    setDeciding(false);
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthOpen(true);
        return;
      }
      setError(res.error.message);
      return;
    }
    setInv(res.data.data);
    setNotice('Decision recorded and equipment status updated.');
    router.refresh();
  }

  return (
    <div className="flex max-w-3xl flex-col gap-6">
      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : inv.status === 'OPEN' && blockedByIndependence ? (
        <div
          role="status"
          className="border-border shadow-card bg-bg text-navy rounded-(--radius-card) border p-6 text-sm"
        >
          <h2 className="text-base font-semibold">
            Independent QA release required (ISO/IEC 17025)
          </h2>
          <p className="text-muted mt-1">
            Impartiality controls prevent the calibration recorder or investigation opener from
            recording the final release decision. Ask another authorized QA Manager to review and
            close this investigation.
          </p>
        </div>
      ) : null}
      {notice ? (
        <p role="status" className="text-status-available text-sm font-medium">
          {notice}
        </p>
      ) : inv.status === 'OPEN' && blockedByIndependence ? (
        <div
          role="status"
          className="border-border shadow-card bg-bg text-navy rounded-(--radius-card) border p-6 text-sm"
        >
          <h2 className="text-base font-semibold">
            Independent QA release required (ISO/IEC 17025)
          </h2>
          <p className="text-muted mt-1">
            Impartiality controls prevent the calibration recorder or investigation opener from
            recording the final release decision. Ask another authorized QA Manager to review and
            close this investigation.
          </p>
        </div>
      ) : null}

      <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
        <dl className="grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Equipment</dt>
            <dd className="text-navy font-semibold">
              {inv.equipmentCode} — {inv.equipmentName}
            </dd>
          </div>
          <div>
            <dt className="text-muted">Trigger result</dt>
            <dd className="text-navy font-semibold">{inv.triggerResult.replace(/_/g, ' ')}</dd>
          </div>
          <div>
            <dt className="text-muted">Status</dt>
            <dd className="text-navy font-semibold">{inv.status}</dd>
          </div>
          <div>
            <dt className="text-muted">Opened by</dt>
            <dd className="text-navy font-medium">{inv.openedByName}</dd>
          </div>
        </dl>
      </div>

      <form
        onSubmit={(e) => void saveNotes(e)}
        className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
      >
        <h2 className="text-navy text-lg font-semibold">Findings & corrective action</h2>
        <FormField id="inv-root" label="Root cause">
          <textarea
            id="inv-root"
            value={rootCause}
            disabled={!canUpdate || inv.status === 'CLOSED'}
            onChange={(e) => setRootCause(e.target.value)}
            className={textareaClasses}
          />
        </FormField>
        <FormField id="inv-impact" label="Impact assessment">
          <textarea
            id="inv-impact"
            value={impactAssessment}
            disabled={!canUpdate || inv.status === 'CLOSED'}
            onChange={(e) => setImpactAssessment(e.target.value)}
            className={textareaClasses}
          />
        </FormField>
        <FormField id="inv-action" label="Corrective action">
          <textarea
            id="inv-action"
            value={correctiveAction}
            disabled={!canUpdate || inv.status === 'CLOSED'}
            onChange={(e) => setCorrectiveAction(e.target.value)}
            className={textareaClasses}
          />
        </FormField>
        {canUpdate && inv.status === 'OPEN' ? (
          <div className="flex justify-end">
            <button type="submit" disabled={savingNotes} className={buttonClasses('secondary')}>
              {savingNotes ? 'Saving…' : 'Save notes'}
            </button>
          </div>
        ) : null}
      </form>

      {inv.status === 'CLOSED' ? (
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-6 text-sm">
          <h2 className="text-navy mb-2 text-lg font-semibold">Release decision</h2>
          <p className="text-navy font-medium">
            Decision: {inv.decision?.replace(/_/g, ' ') ?? '—'}
          </p>
          <p className="text-muted mt-1">{inv.decisionNotes}</p>
          {inv.restrictionText ? (
            <p className="text-status-due mt-2 font-medium">Restriction: {inv.restrictionText}</p>
          ) : null}
          <p className="text-muted mt-2 text-xs">Decided by {inv.decidedByName ?? '—'}</p>
        </div>
      ) : canDecide ? (
        <div className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-6">
          <h2 className="text-navy text-lg font-semibold">Record QA decision</h2>
          <FormField id="inv-decision" label="Decision" required>
            <select
              id="inv-decision"
              value={decision}
              onChange={(e) => setDecision(e.target.value as InvestigationDecision)}
              className={selectClasses}
            >
              {INVESTIGATION_DECISIONS.map((d) => (
                <option key={d} value={d}>
                  {d.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </FormField>
          {decision === 'RELEASE_RESTRICTED' ? (
            <FormField id="inv-decision-rest" label="Restriction text" required>
              <textarea
                id="inv-decision-rest"
                value={restrictionText}
                onChange={(e) => setRestrictionText(e.target.value)}
                className={textareaClasses}
                required
              />
            </FormField>
          ) : null}
          <FormField id="inv-decision-notes" label="Decision justification" required>
            <textarea
              id="inv-decision-notes"
              value={decisionNotes}
              onChange={(e) => setDecisionNotes(e.target.value)}
              className={textareaClasses}
              required
            />
          </FormField>
          <div className="flex justify-end">
            <button
              type="button"
              disabled={deciding}
              onClick={() => void submitDecision()}
              className={buttonClasses('primary')}
            >
              {deciding ? 'Submitting…' : 'Submit decision'}
            </button>
          </div>
        </div>
      ) : inv.status === 'OPEN' && blockedByIndependence ? (
        <div
          role="status"
          className="border-border shadow-card bg-bg text-navy rounded-(--radius-card) border p-6 text-sm"
        >
          <h2 className="text-base font-semibold">
            Independent QA release required (ISO/IEC 17025)
          </h2>
          <p className="text-muted mt-1">
            Impartiality controls prevent the calibration recorder or investigation opener from
            recording the final release decision. Ask another authorized QA Manager to review and
            close this investigation.
          </p>
        </div>
      ) : null}

      <ReauthDialog
        open={reauthOpen}
        actionLabel="record an investigation release decision"
        onCancel={() => setReauthOpen(false)}
        onVerified={() => {
          setReauthOpen(false);
          void submitDecision();
        }}
      />
    </div>
  );
}
