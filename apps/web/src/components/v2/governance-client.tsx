'use client';

import { Activity, Building2, CheckCircle2, ShieldAlert } from 'lucide-react';
import { useState } from 'react';
import {
  formatCalendarDate,
  type InternalAuditStatus,
  type ManagementReviewStatus,
  type RiskStatus,
} from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, textareaClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';

interface RiskRow {
  id: string;
  riskCode: string;
  title: string;
  category: string;
  description: string;
  likelihood: number;
  impact: number;
  riskScore: number;
  mitigationPlan: string;
  ownerName: string;
  status: RiskStatus;
  reviewDate: string | null;
}

interface AuditRow {
  id: string;
  auditCode: string;
  title: string;
  scopeClauses: string[];
  scheduledDate: string;
  conductedDate: string | null;
  leadAuditorName: string;
  summary: string | null;
  findingsCount: number;
  nonconformitiesRaised: number;
  status: InternalAuditStatus;
  closedByName: string | null;
}

interface ReviewRow {
  id: string;
  reviewCode: string;
  title: string;
  meetingDate: string;
  chairedByName: string;
  attendeesSummary: string;
  inputsSummary: string;
  outputsSummary: string;
  improvementDecisions: string | null;
  resourceDecisions: string | null;
  status: ManagementReviewStatus;
  approvedByName: string | null;
}

export function GovernanceClient({
  mode,
  initialData,
  canManage,
  canApprove,
}: {
  mode: 'audits' | 'reviews';
  initialData: { risks: RiskRow[]; audits: AuditRow[]; reviews: ReviewRow[] };
  canManage: boolean;
  canApprove: boolean;
}) {
  const [data, setData] = useState(initialData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [approveTarget, setApproveTarget] = useState<{
    kind: 'INTERNAL_AUDIT' | 'MANAGEMENT_REVIEW';
    id: string;
    label: string;
  } | null>(null);

  const [riskCode, setRiskCode] = useState('');
  const [riskTitle, setRiskTitle] = useState('');
  const [riskCat, setRiskCat] = useState('IMPARTIALITY');
  const [riskDesc, setRiskDesc] = useState('');
  const [likelihood, setLikelihood] = useState('2');
  const [impact, setImpact] = useState('3');
  const [mitigation, setMitigation] = useState('');

  const [auditCode, setAuditCode] = useState('');
  const [auditTitle, setAuditTitle] = useState('');
  const [scopeClauses, setScopeClauses] = useState('4.1, 6.4, 7.6, 8.7');
  const [scheduledDate, setScheduledDate] = useState(new Date().toISOString().slice(0, 10));
  const [auditSummary, setAuditSummary] = useState('');

  const [revCode, setRevCode] = useState('');
  const [revTitle, setRevTitle] = useState('');
  const [meetingDate, setMeetingDate] = useState(new Date().toISOString().slice(0, 10));
  const [attendees, setAttendees] = useState('');
  const [inputs, setInputs] = useState('');
  const [outputs, setOutputs] = useState('');
  const [improvements, setImprovements] = useState('');
  const [resources, setResources] = useState('');

  async function reload() {
    const res = await apiRequest<{
      data: { risks: RiskRow[]; audits: AuditRow[]; reviews: ReviewRow[] };
    }>('/api/v1/governance');
    if (res.ok) setData(res.data.data);
  }

  async function handleCreateRisk(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/governance', {
      method: 'POST',
      body: {
        kind: 'RISK',
        riskCode: riskCode.trim().toUpperCase(),
        title: riskTitle.trim(),
        category: riskCat.trim(),
        description: riskDesc.trim(),
        likelihood: Number(likelihood),
        impact: Number(impact),
        mitigationPlan: mitigation.trim(),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Risk ${riskCode.trim().toUpperCase()} added to register.`);
    setRiskCode('');
    setRiskTitle('');
    setRiskDesc('');
    setMitigation('');
    await reload();
  }

  async function handleCreateAudit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const clauses = scopeClauses
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const res = await apiRequest('/api/v1/governance', {
      method: 'POST',
      body: {
        kind: 'INTERNAL_AUDIT',
        auditCode: auditCode.trim().toUpperCase(),
        title: auditTitle.trim(),
        scopeClauses: clauses.length ? clauses : ['6.4'],
        scheduledDate,
        summary: auditSummary.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Internal audit ${auditCode.trim().toUpperCase()} scheduled.`);
    setAuditCode('');
    setAuditTitle('');
    setAuditSummary('');
    await reload();
  }

  async function handleCreateReview(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/governance', {
      method: 'POST',
      body: {
        kind: 'MANAGEMENT_REVIEW',
        reviewCode: revCode.trim().toUpperCase(),
        title: revTitle.trim(),
        meetingDate,
        attendeesSummary: attendees.trim(),
        inputsSummary: inputs.trim(),
        outputsSummary: outputs.trim(),
        improvementDecisions: improvements.trim() || null,
        resourceDecisions: resources.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Management review ${revCode.trim().toUpperCase()} recorded.`);
    setRevCode('');
    setRevTitle('');
    setAttendees('');
    setInputs('');
    setOutputs('');
    await reload();
  }

  async function executeApprove() {
    if (!approveTarget) return;
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/governance/approve', {
      method: 'POST',
      body: { kind: approveTarget.kind, id: approveTarget.id },
    });
    setBusy(false);
    setApproveTarget(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Approved and closed ${approveTarget.label}.`);
    await reload();
  }

  return (
    <div className="flex flex-col gap-6">
      {notice ? (
        <p
          role="status"
          className="bg-status-ok-bg text-status-ok rounded-lg p-3 text-sm font-medium"
        >
          {notice}
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      {mode === 'audits' ? (
        <>
          <section className="grid gap-6 lg:grid-cols-3">
            <div
              role="region"
              aria-label="Internal audit schedule table"
              tabIndex={0}
              className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2 lg:col-span-2"
            >
              <div className="border-border flex items-center gap-2 border-b px-4 py-3">
                <Activity size={18} className="text-royal-strong" aria-hidden="true" />
                <h2 className="text-navy text-sm font-semibold">
                  Internal audit schedule (Clause 8.8)
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-border bg-bg text-muted border-b uppercase">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Audit #</th>
                    <th className="px-4 py-2.5 font-medium">Title &amp; clauses</th>
                    <th className="px-4 py-2.5 font-medium">Scheduled</th>
                    <th className="px-4 py-2.5 font-medium">Lead auditor</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                    {canApprove ? (
                      <th className="px-4 py-2.5 text-right font-medium">Approve</th>
                    ) : null}
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {data.audits.length === 0 ? (
                    <tr>
                      <td colSpan={canApprove ? 6 : 5} className="text-muted px-4 py-6 text-center">
                        No internal audits planned yet.
                      </td>
                    </tr>
                  ) : (
                    data.audits.map((a) => (
                      <tr key={a.id}>
                        <td className="text-royal-strong px-4 py-3 font-mono font-semibold">
                          {a.auditCode}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-navy font-medium">{a.title}</div>
                          <div className="text-muted text-[11px]">
                            Clauses: {a.scopeClauses.join(', ')}
                          </div>
                        </td>
                        <td className="text-muted px-4 py-3 tabular-nums">
                          {formatCalendarDate(a.scheduledDate)}
                        </td>
                        <td className="text-navy px-4 py-3">{a.leadAuditorName}</td>
                        <td className="px-4 py-3">
                          <span
                            className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              a.status === 'COMPLETED'
                                ? 'bg-status-ok-bg text-status-ok'
                                : 'bg-status-due-bg text-status-due'
                            }`}
                          >
                            {a.status}
                          </span>
                        </td>
                        {canApprove ? (
                          <td className="px-4 py-3 text-right">
                            {a.status !== 'COMPLETED' ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setApproveTarget({
                                    kind: 'INTERNAL_AUDIT',
                                    id: a.id,
                                    label: a.auditCode,
                                  })
                                }
                                className={buttonClasses('secondary')}
                              >
                                <CheckCircle2 size={13} aria-hidden="true" />
                                Complete
                              </button>
                            ) : (
                              <span className="text-muted">Closed</span>
                            )}
                          </td>
                        ) : null}
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {canManage ? (
              <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
                <h2 className="text-navy mb-3 text-sm font-semibold">Schedule internal audit</h2>
                <form onSubmit={(e) => void handleCreateAudit(e)} className="flex flex-col gap-3">
                  <FormField id="au-code" label="Audit code" required>
                    <input
                      id="au-code"
                      type="text"
                      value={auditCode}
                      onChange={(e) => setAuditCode(e.target.value)}
                      placeholder="IA-2026-01"
                      className={inputClasses}
                      required
                    />
                  </FormField>
                  <FormField id="au-title" label="Audit title" required>
                    <input
                      id="au-title"
                      type="text"
                      value={auditTitle}
                      onChange={(e) => setAuditTitle(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                  <FormField id="au-clauses" label="Scope clauses (comma-separated)" required>
                    <input
                      id="au-clauses"
                      type="text"
                      value={scopeClauses}
                      onChange={(e) => setScopeClauses(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                  <FormField id="au-date" label="Scheduled date" required>
                    <input
                      id="au-date"
                      type="date"
                      value={scheduledDate}
                      onChange={(e) => setScheduledDate(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                  <FormField id="au-sum" label="Plan / summary">
                    <textarea
                      id="au-sum"
                      value={auditSummary}
                      onChange={(e) => setAuditSummary(e.target.value)}
                      className={textareaClasses}
                    />
                  </FormField>
                  <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                    Schedule audit
                  </button>
                </form>
              </aside>
            ) : null}
          </section>

          <section className="grid gap-6 lg:grid-cols-3">
            <div
              role="region"
              aria-label="Risks and opportunities register table"
              tabIndex={0}
              className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2 lg:col-span-2"
            >
              <div className="border-border flex items-center gap-2 border-b px-4 py-3">
                <ShieldAlert size={18} className="text-royal-strong" aria-hidden="true" />
                <h2 className="text-navy text-sm font-semibold">
                  Risks &amp; opportunities register (Clause 8.5)
                </h2>
              </div>
              <table className="w-full text-left text-xs">
                <thead className="border-border bg-bg text-muted border-b uppercase">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">Risk #</th>
                    <th className="px-4 py-2.5 font-medium">Title / Category</th>
                    <th className="px-4 py-2.5 font-medium">L × I = Score</th>
                    <th className="px-4 py-2.5 font-medium">Mitigation plan</th>
                    <th className="px-4 py-2.5 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {data.risks.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-muted px-4 py-6 text-center">
                        No risks logged in register yet.
                      </td>
                    </tr>
                  ) : (
                    data.risks.map((rk) => (
                      <tr key={rk.id}>
                        <td className="text-navy px-4 py-3 font-mono font-semibold">
                          {rk.riskCode}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-navy font-medium">{rk.title}</div>
                          <div className="text-muted text-[11px]">{rk.category}</div>
                        </td>
                        <td className="text-navy px-4 py-3 font-mono tabular-nums">
                          {rk.likelihood} × {rk.impact} = <strong>{rk.riskScore}</strong>
                        </td>
                        <td className="text-muted px-4 py-3">{rk.mitigationPlan}</td>
                        <td className="text-navy px-4 py-3 font-medium">{rk.status}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {canManage ? (
              <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
                <h2 className="text-navy mb-3 text-sm font-semibold">Log risk / opportunity</h2>
                <form onSubmit={(e) => void handleCreateRisk(e)} className="flex flex-col gap-3">
                  <div className="grid grid-cols-2 gap-2">
                    <FormField id="rk-code" label="Code" required>
                      <input
                        id="rk-code"
                        type="text"
                        value={riskCode}
                        onChange={(e) => setRiskCode(e.target.value)}
                        placeholder="RSK-01"
                        className={inputClasses}
                        required
                      />
                    </FormField>
                    <FormField id="rk-cat" label="Category" required>
                      <input
                        id="rk-cat"
                        type="text"
                        value={riskCat}
                        onChange={(e) => setRiskCat(e.target.value)}
                        className={inputClasses}
                        required
                      />
                    </FormField>
                  </div>
                  <FormField id="rk-title" label="Risk title" required>
                    <input
                      id="rk-title"
                      type="text"
                      value={riskTitle}
                      onChange={(e) => setRiskTitle(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                  <FormField id="rk-desc" label="Description" required>
                    <textarea
                      id="rk-desc"
                      value={riskDesc}
                      onChange={(e) => setRiskDesc(e.target.value)}
                      className={textareaClasses}
                      required
                    />
                  </FormField>
                  <div className="grid grid-cols-2 gap-2">
                    <FormField id="rk-lik" label="Likelihood (1-5)">
                      <input
                        id="rk-lik"
                        type="number"
                        min={1}
                        max={5}
                        value={likelihood}
                        onChange={(e) => setLikelihood(e.target.value)}
                        className={inputClasses}
                      />
                    </FormField>
                    <FormField id="rk-imp" label="Impact (1-5)">
                      <input
                        id="rk-imp"
                        type="number"
                        min={1}
                        max={5}
                        value={impact}
                        onChange={(e) => setImpact(e.target.value)}
                        className={inputClasses}
                      />
                    </FormField>
                  </div>
                  <FormField id="rk-mit" label="Mitigation plan" required>
                    <textarea
                      id="rk-mit"
                      value={mitigation}
                      onChange={(e) => setMitigation(e.target.value)}
                      className={textareaClasses}
                      required
                    />
                  </FormField>
                  <button type="submit" disabled={busy} className={buttonClasses('secondary')}>
                    Add risk entry
                  </button>
                </form>
              </aside>
            ) : null}
          </section>
        </>
      ) : (
        <section className="grid gap-6 lg:grid-cols-3">
          <div
            role="region"
            aria-label="Management review records"
            tabIndex={0}
            className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2 lg:col-span-2"
          >
            <div className="border-border flex items-center gap-2 border-b px-4 py-3">
              <Building2 size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-sm font-semibold">
                Management review records (Clause 8.9)
              </h2>
            </div>
            <div className="divide-border divide-y">
              {data.reviews.length === 0 ? (
                <p className="text-muted px-4 py-8 text-center text-xs">
                  No management review sessions recorded yet.
                </p>
              ) : (
                data.reviews.map((mr) => (
                  <article key={mr.id} className="flex flex-col gap-2 p-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-royal-strong font-mono font-semibold">
                          {mr.reviewCode}
                        </span>{' '}
                        <strong className="text-navy text-sm">{mr.title}</strong>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`rounded-full px-2.5 py-0.5 font-semibold ${
                            mr.status === 'CLOSED'
                              ? 'bg-status-ok-bg text-status-ok'
                              : 'bg-status-due-bg text-status-due'
                          }`}
                        >
                          {mr.status}
                        </span>
                        {canApprove && mr.status !== 'CLOSED' ? (
                          <button
                            type="button"
                            onClick={() =>
                              setApproveTarget({
                                kind: 'MANAGEMENT_REVIEW',
                                id: mr.id,
                                label: mr.reviewCode,
                              })
                            }
                            className={buttonClasses('primary')}
                          >
                            Approve &amp; close
                          </button>
                        ) : null}
                      </div>
                    </div>
                    <p className="text-muted">
                      Date: {formatCalendarDate(mr.meetingDate)} · Chair: {mr.chairedByName} ·
                      Attendees: {mr.attendeesSummary}
                    </p>
                    <p className="text-navy">
                      <strong>Inputs (8.9.2):</strong> {mr.inputsSummary}
                    </p>
                    <p className="text-navy">
                      <strong>Outputs &amp; Decisions (8.9.3):</strong> {mr.outputsSummary}
                    </p>
                    {mr.approvedByName ? (
                      <p className="text-status-ok font-medium">Approved by {mr.approvedByName}</p>
                    ) : null}
                  </article>
                ))
              )}
            </div>
          </div>

          {canManage ? (
            <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
              <h2 className="text-navy mb-3 text-sm font-semibold">Log management review</h2>
              <form onSubmit={(e) => void handleCreateReview(e)} className="flex flex-col gap-3">
                <FormField id="mr-code" label="Review code" required>
                  <input
                    id="mr-code"
                    type="text"
                    value={revCode}
                    onChange={(e) => setRevCode(e.target.value)}
                    placeholder="MR-2026-Q4"
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="mr-title" label="Session title" required>
                  <input
                    id="mr-title"
                    type="text"
                    value={revTitle}
                    onChange={(e) => setRevTitle(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="mr-date" label="Meeting date" required>
                  <input
                    id="mr-date"
                    type="date"
                    value={meetingDate}
                    onChange={(e) => setMeetingDate(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="mr-att" label="Attendees" required>
                  <input
                    id="mr-att"
                    type="text"
                    value={attendees}
                    onChange={(e) => setAttendees(e.target.value)}
                    placeholder="Lab Director, QA Manager, Lead Tech"
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="mr-in" label="Inputs reviewed (8.9.2)" required>
                  <textarea
                    id="mr-in"
                    value={inputs}
                    onChange={(e) => setInputs(e.target.value)}
                    className={textareaClasses}
                    required
                  />
                </FormField>
                <FormField id="mr-out" label="Outputs & actions (8.9.3)" required>
                  <textarea
                    id="mr-out"
                    value={outputs}
                    onChange={(e) => setOutputs(e.target.value)}
                    className={textareaClasses}
                    required
                  />
                </FormField>
                <FormField id="mr-imp" label="Improvement actions (Clause 8.6)">
                  <input
                    id="mr-imp"
                    type="text"
                    value={improvements}
                    onChange={(e) => setImprovements(e.target.value)}
                    className={inputClasses}
                  />
                </FormField>
                <FormField id="mr-res" label="Resource adequacy decisions">
                  <input
                    id="mr-res"
                    type="text"
                    value={resources}
                    onChange={(e) => setResources(e.target.value)}
                    className={inputClasses}
                  />
                </FormField>
                <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                  Record management review
                </button>
              </form>
            </aside>
          ) : null}
        </section>
      )}

      <ReauthDialog
        open={approveTarget !== null}
        actionLabel={approveTarget ? `approve and close ${approveTarget.label}` : 'approve record'}
        onVerified={executeApprove}
        onCancel={() => setApproveTarget(null)}
      />
    </div>
  );
}
