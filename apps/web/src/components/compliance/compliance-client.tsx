'use client';

import { Building2, CheckCircle2, FilePlus2, Scale, ShieldCheck, UserCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import {
  ISO_APPLICABILITY_MODES,
  ISO_COMPLIANCE_STATUSES,
  formatCalendarDate,
  formatDate,
  type IsoApplicabilityMode,
  type IsoComplianceStatus,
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

export interface ComplianceRequirementRow {
  id: string;
  standardId: string;
  editionYear: string;
  clauseNumber: string;
  parentClause: string;
  requirementTitle: string;
  applicability: IsoApplicabilityMode;
  implementationStatus: IsoComplianceStatus;
  responsibleDepartmentId: string | null;
  responsibleDepartmentName: string | null;
  responsibleUserId: string | null;
  responsibleUserName: string | null;
  supportingProcedure: string | null;
  relatedRecordsSummary: string | null;
  gapDescription: string | null;
  correctiveActionRef: string | null;
  verificationStatus: string;
  verifiedByName: string | null;
  lastReviewedAt: string | null;
  nextReviewDate: string | null;
  evidences: {
    id: string;
    title: string;
    evidenceType: string;
    referencePath: string | null;
    certificateId: string | null;
    certificateFilename: string | null;
    documentRevisionId: string | null;
    documentRef: string | null;
    submittedByName: string;
    submittedAt: string;
    notes: string | null;
  }[];
}

export interface ImpartialityRow {
  id: string;
  userName: string;
  userRole: string;
  recordType: string;
  riskDescription: string | null;
  conflictDeclared: boolean;
  conflictDetails: string | null;
  confidentialitySigned: boolean;
  acknowledgedAt: string;
  nextReviewDate: string | null;
}

export interface LaboratoryProfileDto {
  id: string;
  code: string;
  name: string;
  accreditationBody: string | null;
  accreditationNumber: string | null;
  activityScopeSummary: string;
  directorUserId: string | null;
  directorName: string | null;
  isAccreditedLab: boolean;
  orgChartSummary: string | null;
}

export function ComplianceClient({
  initialRequirements,
  initialImpartiality,
  initialLab,
  departments,
  users,
  canUpdate,
  canVerify,
  timeZone,
}: {
  initialRequirements: ComplianceRequirementRow[];
  initialImpartiality: ImpartialityRow[];
  initialLab: LaboratoryProfileDto | null;
  departments: { id: string; name: string }[];
  users: { id: string; fullName: string }[];
  canUpdate: boolean;
  canVerify: boolean;
  timeZone: string;
}) {
  const [requirements, setRequirements] = useState(initialRequirements);
  const [impartiality, setImpartiality] = useState(initialImpartiality);
  const [lab, setLab] = useState(initialLab);
  const [tab, setTab] = useState<'clauses' | 'impartiality' | 'laboratory'>('clauses');
  const [clauseFilter, setClauseFilter] = useState('ALL');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Edit requirement modal/drawer
  const [editing, setEditing] = useState<ComplianceRequirementRow | null>(null);
  const [editApp, setEditApp] = useState<IsoApplicabilityMode>('APPLICABLE');
  const [editStatus, setEditStatus] = useState<IsoComplianceStatus>('NOT_IMPLEMENTED');
  const [editDeptId, setEditDeptId] = useState('');
  const [editUserId, setEditUserId] = useState('');
  const [editProc, setEditProc] = useState('');
  const [editRecords, setEditRecords] = useState('');
  const [editGap, setEditGap] = useState('');
  const [editCapaRef, setEditCapaRef] = useState('');
  const [editNextReview, setEditNextReview] = useState('');

  // Evidence attachment
  const [evTarget, setEvTarget] = useState<ComplianceRequirementRow | null>(null);
  const [evTitle, setEvTitle] = useState('');
  const [evType, setEvType] = useState('PROCEDURE_REFERENCE');
  const [evRefPath, setEvRefPath] = useState('');
  const [evNotes, setEvNotes] = useState('');

  // Verify reauth
  const [verifyTarget, setVerifyTarget] = useState<{ id: string; approved: boolean } | null>(null);

  // Impartiality form
  const [impType, setImpType] = useState<
    'CONFLICT_DECLARATION' | 'CONFIDENTIALITY_ACK' | 'IMPARTIALITY_RISK_REVIEW'
  >('CONFIDENTIALITY_ACK');
  const [impRisk, setImpRisk] = useState('');
  const [impConflict, setImpConflict] = useState(false);
  const [impConfDetails, setImpConfDetails] = useState('');
  const [impSigned, setImpSigned] = useState(true);

  // Laboratory form
  const [labName, setLabName] = useState(initialLab?.name ?? '');
  const [labAccredited, setLabAccredited] = useState(initialLab?.isAccreditedLab ?? false);
  const [labBody, setLabBody] = useState(initialLab?.accreditationBody ?? '');
  const [labNum, setLabNum] = useState(initialLab?.accreditationNumber ?? '');
  const [labScope, setLabScope] = useState(initialLab?.activityScopeSummary ?? '');
  const [labOrg, setLabOrg] = useState(initialLab?.orgChartSummary ?? '');
  const [reauthLab, setReauthLab] = useState(false);

  async function reloadAll() {
    const [rRes, iRes, lRes] = await Promise.all([
      apiRequest<{ data: ComplianceRequirementRow[] }>('/api/v1/compliance/requirements'),
      apiRequest<{ data: ImpartialityRow[] }>('/api/v1/compliance/impartiality'),
      apiRequest<{ data: LaboratoryProfileDto | null }>('/api/v1/compliance/laboratory'),
    ]);
    if (rRes.ok) setRequirements(rRes.data.data);
    if (iRes.ok) setImpartiality(iRes.data.data);
    if (lRes.ok && lRes.data.data) setLab(lRes.data.data);
  }

  async function handleSaveClause(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    setBusy(true);
    setMessage(null);
    const res = await apiRequest('/api/v1/compliance/requirements', {
      method: 'PATCH',
      body: {
        id: editing.id,
        applicability: editApp,
        implementationStatus: editStatus,
        responsibleDepartmentId: editDeptId || null,
        responsibleUserId: editUserId || null,
        supportingProcedure: editProc.trim() || null,
        relatedRecordsSummary: editRecords.trim() || null,
        gapDescription: editGap.trim() || null,
        correctiveActionRef: editCapaRef.trim() || null,
        nextReviewDate: editNextReview || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setMessage({ ok: true, text: `Updated ISO 17025 Clause ${editing.clauseNumber}.` });
    setEditing(null);
    await reloadAll();
  }

  async function handleAttachEvidence(e: React.FormEvent) {
    e.preventDefault();
    if (!evTarget) return;
    setBusy(true);
    setMessage(null);
    const res = await apiRequest('/api/v1/compliance/evidences', {
      method: 'POST',
      body: {
        requirementId: evTarget.id,
        title: evTitle.trim(),
        evidenceType: evType,
        referencePath: evRefPath.trim() || null,
        notes: evNotes.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setMessage({ ok: true, text: `Attached evidence to Clause ${evTarget.clauseNumber}.` });
    setEvTarget(null);
    setEvTitle('');
    setEvRefPath('');
    await reloadAll();
  }

  async function submitVerification(id: string, approved: boolean) {
    setBusy(true);
    setMessage(null);
    const res = await apiRequest(`/api/v1/compliance/requirements/${id}/verify`, {
      method: 'POST',
      body: { approved },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setVerifyTarget({ id, approved });
        return;
      }
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setVerifyTarget(null);
    setMessage({
      ok: true,
      text: approved
        ? 'Clause verification approved with supporting evidence.'
        : 'Clause marked REQUIRES REVIEW.',
    });
    await reloadAll();
  }

  async function handleLogImpartiality(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    const res = await apiRequest('/api/v1/compliance/impartiality', {
      method: 'POST',
      body: {
        recordType: impType,
        riskDescription: impRisk.trim() || null,
        conflictDeclared: impConflict,
        conflictDetails: impConfDetails.trim() || null,
        confidentialitySigned: impSigned,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setMessage({ ok: true, text: 'Impartiality / confidentiality acknowledgment recorded.' });
    setImpRisk('');
    setImpConfDetails('');
    await reloadAll();
  }

  async function handleSaveLab() {
    setBusy(true);
    setMessage(null);
    const res = await apiRequest('/api/v1/compliance/laboratory', {
      method: 'PATCH',
      body: {
        name: labName.trim(),
        isAccreditedLab: labAccredited,
        accreditationBody: labBody.trim() || null,
        accreditationNumber: labNum.trim() || null,
        activityScopeSummary: labScope.trim(),
        orgChartSummary: labOrg.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthLab(true);
        return;
      }
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setReauthLab(false);
    setMessage({ ok: true, text: 'Laboratory scope & organizational profile saved.' });
    await reloadAll();
  }

  const filteredReqs = useMemo(() => {
    if (clauseFilter === 'ALL') return requirements;
    return requirements.filter((r) => r.parentClause === clauseFilter);
  }, [requirements, clauseFilter]);

  const verifiedCount = requirements.filter((r) => r.implementationStatus === 'VERIFIED').length;
  const totalApplicable = requirements.filter((r) => r.applicability === 'APPLICABLE').length;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Applicable ISO 17025 clauses</p>
          <p className="text-navy mt-1 text-2xl font-semibold tabular-nums">
            {totalApplicable.toLocaleString('en-US')} / {requirements.length}
          </p>
        </div>
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Evidence-verified clauses</p>
          <p className="text-status-ok mt-1 text-2xl font-semibold tabular-nums">
            {verifiedCount.toLocaleString('en-US')}
          </p>
        </div>
        <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-4">
          <p className="text-muted text-xs">Impartiality &amp; confidentiality records</p>
          <p className="text-navy mt-1 text-2xl font-semibold tabular-nums">
            {impartiality.length.toLocaleString('en-US')}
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

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab('clauses')}
          className={buttonClasses(tab === 'clauses' ? 'primary' : 'secondary')}
        >
          <ShieldCheck size={16} aria-hidden="true" />
          Requirements register ({requirements.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('impartiality')}
          className={buttonClasses(tab === 'impartiality' ? 'primary' : 'secondary')}
        >
          <Scale size={16} aria-hidden="true" />
          4.1 Impartiality &amp; 4.2 Confidentiality ({impartiality.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('laboratory')}
          className={buttonClasses(tab === 'laboratory' ? 'primary' : 'secondary')}
        >
          <Building2 size={16} aria-hidden="true" />
          Clause 5 Organization &amp; scope
        </button>
      </div>

      {tab === 'clauses' ? (
        <div className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {['ALL', '4', '5', '6', '7', '8'].map((cl) => (
                <button
                  key={cl}
                  type="button"
                  onClick={() => setClauseFilter(cl)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                    clauseFilter === cl
                      ? 'bg-navy text-white'
                      : 'border-border text-navy border bg-white hover:bg-bg'
                  }`}
                >
                  {cl === 'ALL' ? 'All clauses' : `Clause ${cl}`}
                </button>
              ))}
            </div>
            <p className="text-muted text-xs">
              Note: Verification requires linked evidence or procedure + authorized approval.
            </p>
          </div>

          {editing ? (
            <form
              onSubmit={(e) => void handleSaveClause(e)}
              className="border-royal/40 shadow-card grid gap-4 rounded-(--radius-card) border bg-white p-5 sm:grid-cols-3"
            >
              <h2 className="text-navy text-base font-semibold sm:col-span-3">
                Update Clause {editing.clauseNumber} — {editing.requirementTitle}
              </h2>
              <FormField id="cl-app" label="Applicability">
                <select
                  id="cl-app"
                  value={editApp}
                  onChange={(e) => setEditApp(e.target.value as IsoApplicabilityMode)}
                  className={selectClasses}
                >
                  {ISO_APPLICABILITY_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="cl-stat" label="Implementation status">
                <select
                  id="cl-stat"
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as IsoComplianceStatus)}
                  className={selectClasses}
                >
                  {ISO_COMPLIANCE_STATUSES.map((st) => (
                    <option key={st} value={st} disabled={st === 'VERIFIED'}>
                      {st.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="cl-dept" label="Responsible department">
                <select
                  id="cl-dept"
                  value={editDeptId}
                  onChange={(e) => setEditDeptId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">Unassigned</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="cl-user" label="Responsible person">
                <select
                  id="cl-user"
                  value={editUserId}
                  onChange={(e) => setEditUserId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">Unassigned</option>
                  {users.map((u) => (
                    <option key={u.id} value={u.id}>
                      {u.fullName}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="cl-proc" label="Supporting procedure (SOP ref)">
                <input
                  id="cl-proc"
                  type="text"
                  value={editProc}
                  onChange={(e) => setEditProc(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="cl-next" label="Next review date">
                <input
                  id="cl-next"
                  type="date"
                  value={editNextReview}
                  onChange={(e) => setEditNextReview(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="cl-rec" label="Related records summary" className="sm:col-span-2">
                <input
                  id="cl-rec"
                  type="text"
                  value={editRecords}
                  onChange={(e) => setEditRecords(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="cl-capa" label="Corrective action ref">
                <input
                  id="cl-capa"
                  type="text"
                  value={editCapaRef}
                  onChange={(e) => setEditCapaRef(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="cl-gap" label="Gap description" className="sm:col-span-3">
                <textarea
                  id="cl-gap"
                  value={editGap}
                  onChange={(e) => setEditGap(e.target.value)}
                  className={textareaClasses}
                />
              </FormField>
              <div className="flex justify-end gap-2 sm:col-span-3">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className={buttonClasses('secondary')}
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                  Save assessment
                </button>
              </div>
            </form>
          ) : null}

          {evTarget ? (
            <form
              onSubmit={(e) => void handleAttachEvidence(e)}
              className="border-royal/40 shadow-card grid gap-4 rounded-(--radius-card) border bg-white p-5 sm:grid-cols-2"
            >
              <h2 className="text-navy text-base font-semibold sm:col-span-2">
                Attach verification evidence to Clause {evTarget.clauseNumber}
              </h2>
              <FormField id="ev-title" label="Evidence title" required>
                <input
                  id="ev-title"
                  type="text"
                  value={evTitle}
                  onChange={(e) => setEvTitle(e.target.value)}
                  placeholder="Signed Impartiality Policy Register 2026"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="ev-type" label="Evidence type" required>
                <input
                  id="ev-type"
                  type="text"
                  value={evType}
                  onChange={(e) => setEvType(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="ev-ref" label="Reference / document path" className="sm:col-span-2">
                <input
                  id="ev-ref"
                  type="text"
                  value={evRefPath}
                  onChange={(e) => setEvRefPath(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="ev-notes" label="Notes" className="sm:col-span-2">
                <input
                  id="ev-notes"
                  type="text"
                  value={evNotes}
                  onChange={(e) => setEvNotes(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <div className="flex justify-end gap-2 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setEvTarget(null)}
                  className={buttonClasses('secondary')}
                >
                  Cancel
                </button>
                <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                  Attach evidence
                </button>
              </div>
            </form>
          ) : null}

          <div className="flex flex-col gap-3">
            {filteredReqs.map((r) => (
              <article
                key={r.id}
                className="border-border shadow-card flex flex-col gap-2 rounded-(--radius-card) border bg-white p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-navy font-mono text-xs font-semibold">
                        Clause {r.clauseNumber}
                      </span>
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          r.implementationStatus === 'VERIFIED'
                            ? 'bg-status-available-bg text-status-available'
                            : r.implementationStatus === 'REQUIRES_REVIEW' ||
                                r.implementationStatus === 'NOT_IMPLEMENTED'
                              ? 'bg-status-overdue-bg text-status-overdue'
                              : 'bg-status-due-bg text-status-due'
                        }`}
                      >
                        {r.implementationStatus.replace(/_/g, ' ')}
                      </span>
                      <span className="text-muted text-xs">{r.applicability}</span>
                    </div>
                    <h3 className="text-navy mt-1 text-sm font-semibold">{r.requirementTitle}</h3>
                    <p className="text-muted mt-0.5 text-xs">
                      Owner: {r.responsibleUserName ?? 'Unassigned'} · Dept:{' '}
                      {r.responsibleDepartmentName ?? 'Unassigned'} · Procedure:{' '}
                      {r.supportingProcedure ?? 'Not linked'}
                      {r.nextReviewDate
                        ? ` · Next review: ${formatCalendarDate(r.nextReviewDate)}`
                        : ''}
                    </p>
                    {r.gapDescription ? (
                      <p className="text-status-due mt-1 text-xs">Gap: {r.gapDescription}</p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    {canUpdate ? (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setEditing(r);
                            setEditApp(r.applicability);
                            setEditStatus(r.implementationStatus);
                            setEditDeptId(r.responsibleDepartmentId ?? '');
                            setEditUserId(r.responsibleUserId ?? '');
                            setEditProc(r.supportingProcedure ?? '');
                            setEditRecords(r.relatedRecordsSummary ?? '');
                            setEditGap(r.gapDescription ?? '');
                            setEditCapaRef(r.correctiveActionRef ?? '');
                            setEditNextReview(r.nextReviewDate ?? '');
                          }}
                          className={buttonClasses('secondary')}
                        >
                          Edit status
                        </button>
                        <button
                          type="button"
                          onClick={() => setEvTarget(r)}
                          className={buttonClasses('secondary')}
                        >
                          <FilePlus2 size={13} aria-hidden="true" />
                          Add evidence
                        </button>
                      </>
                    ) : null}
                    {canVerify ? (
                      <button
                        type="button"
                        onClick={() => void submitVerification(r.id, true)}
                        className={buttonClasses('primary')}
                      >
                        <CheckCircle2 size={13} aria-hidden="true" />
                        Verify
                      </button>
                    ) : null}
                  </div>
                </div>

                {r.evidences.length > 0 ? (
                  <ul className="border-border bg-bg/50 mt-1 flex flex-col gap-1 rounded-lg border px-3 py-2 text-xs">
                    {r.evidences.map((ev) => (
                      <li key={ev.id} className="text-navy">
                        <strong>{ev.title}</strong> ({ev.evidenceType}) —{' '}
                        <span className="text-muted">
                          {ev.referencePath ??
                            ev.documentRef ??
                            ev.certificateFilename ??
                            'Attached'}{' '}
                          by {ev.submittedByName}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </article>
            ))}
          </div>
        </div>
      ) : tab === 'impartiality' ? (
        <div className="flex flex-col gap-5">
          <form
            onSubmit={(e) => void handleLogImpartiality(e)}
            className="border-border shadow-card grid gap-4 rounded-(--radius-card) border bg-white p-5 sm:grid-cols-2"
          >
            <h2 className="text-navy flex items-center gap-2 text-base font-semibold sm:col-span-2">
              <UserCheck size={18} className="text-royal-strong" aria-hidden="true" />
              Log impartiality declaration or confidentiality acknowledgment (Clauses 4.1 &amp; 4.2)
            </h2>
            <FormField id="im-type" label="Record type" required>
              <select
                id="im-type"
                value={impType}
                onChange={(e) => setImpType(e.target.value as typeof impType)}
                className={selectClasses}
              >
                <option value="CONFIDENTIALITY_ACK">Confidentiality acknowledgment (4.2)</option>
                <option value="CONFLICT_DECLARATION">Conflict-of-interest declaration (4.1)</option>
                <option value="IMPARTIALITY_RISK_REVIEW">
                  Periodic impartiality risk review (4.1.4)
                </option>
              </select>
            </FormField>
            <FormField id="im-risk" label="Impartiality / confidentiality scope or risk notes">
              <input
                id="im-risk"
                type="text"
                value={impRisk}
                onChange={(e) => setImpRisk(e.target.value)}
                className={inputClasses}
              />
            </FormField>
            <label className="text-navy flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={impSigned}
                onChange={(e) => setImpSigned(e.target.checked)}
              />
              Confidentiality commitment acknowledged
            </label>
            <label className="text-navy flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={impConflict}
                onChange={(e) => setImpConflict(e.target.checked)}
              />
              Potential conflict of interest declared
            </label>
            {impConflict ? (
              <FormField
                id="im-cdet"
                label="Conflict details & mitigation"
                className="sm:col-span-2"
              >
                <textarea
                  id="im-cdet"
                  value={impConfDetails}
                  onChange={(e) => setImpConfDetails(e.target.value)}
                  className={textareaClasses}
                />
              </FormField>
            ) : null}
            <div className="flex justify-end sm:col-span-2">
              <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                Submit signed record
              </button>
            </div>
          </form>

          <div
            role="region"
            aria-label="Impartiality and confidentiality records"
            tabIndex={0}
            className="border-border shadow-card overflow-auto rounded-(--radius-card) border bg-white"
          >
            <table className="w-full border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr>
                  <th className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold">
                    Date
                  </th>
                  <th className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold">
                    Personnel
                  </th>
                  <th className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold">
                    Type
                  </th>
                  <th className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-xs font-semibold">
                    Conflict / Confidentiality
                  </th>
                </tr>
              </thead>
              <tbody>
                {impartiality.map((row) => (
                  <tr key={row.id}>
                    <td className="border-border text-navy border-b px-4 py-3 whitespace-nowrap tabular-nums">
                      {formatDate(new Date(row.acknowledgedAt), timeZone)}
                    </td>
                    <td className="border-border border-b px-4 py-3 text-xs">
                      <span className="text-navy font-medium">{row.userName}</span>
                      <span className="text-muted block">{row.userRole}</span>
                    </td>
                    <td className="border-border text-navy border-b px-4 py-3 text-xs font-semibold">
                      {row.recordType.replace(/_/g, ' ')}
                    </td>
                    <td className="border-border border-b px-4 py-3 text-xs">
                      {row.confidentialitySigned ? 'Confidentiality signed' : 'Unsigned'} ·{' '}
                      {row.conflictDeclared
                        ? `Conflict declared: ${row.conflictDetails ?? ''}`
                        : 'No conflict declared'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveLab();
          }}
          className="border-border shadow-card grid max-w-3xl gap-4 rounded-(--radius-card) border bg-white p-6"
        >
          <h2 className="text-navy text-base font-semibold">
            Laboratory organizational profile &amp; scope (ISO/IEC 17025 Clause 5)
          </h2>
          {lab ? (
            <p className="text-muted text-xs">
              Code: <code className="font-mono">{lab.code}</code> · Director:{' '}
              {lab.directorName ?? 'Unassigned'}
            </p>
          ) : null}
          <FormField id="lb-name" label="Laboratory / entity name" required>
            <input
              id="lb-name"
              type="text"
              value={labName}
              onChange={(e) => setLabName(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <label className="text-navy flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={labAccredited}
              onChange={(e) => setLabAccredited(e.target.checked)}
            />
            Accredited calibration / testing laboratory under ISO/IEC 17025:2017
          </label>
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField id="lb-body" label="Accreditation body (if applicable)">
              <input
                id="lb-body"
                type="text"
                value={labBody}
                onChange={(e) => setLabBody(e.target.value)}
                className={inputClasses}
              />
            </FormField>
            <FormField id="lb-num" label="Accreditation certificate number">
              <input
                id="lb-num"
                type="text"
                value={labNum}
                onChange={(e) => setLabNum(e.target.value)}
                className={inputClasses}
              />
            </FormField>
          </div>
          <FormField id="lb-scope" label="Laboratory activity scope (Clause 5.3)" required>
            <textarea
              id="lb-scope"
              value={labScope}
              onChange={(e) => setLabScope(e.target.value)}
              className={textareaClasses}
              required
            />
          </FormField>
          <FormField id="lb-org" label="Organizational authority & management structure (5.5)">
            <textarea
              id="lb-org"
              value={labOrg}
              onChange={(e) => setLabOrg(e.target.value)}
              className={textareaClasses}
            />
          </FormField>
          {canVerify ? (
            <div className="flex justify-end">
              <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                Save laboratory profile
              </button>
            </div>
          ) : null}
        </form>
      )}

      <ReauthDialog
        open={verifyTarget !== null}
        actionLabel="verify ISO/IEC 17025 clause compliance"
        onVerified={async () => {
          if (verifyTarget) await submitVerification(verifyTarget.id, verifyTarget.approved);
        }}
        onCancel={() => setVerifyTarget(null)}
      />

      <ReauthDialog
        open={reauthLab}
        actionLabel="update laboratory organizational scope"
        onVerified={handleSaveLab}
        onCancel={() => setReauthLab(false)}
      />
    </div>
  );
}
