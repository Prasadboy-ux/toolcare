'use client';

import { AlertOctagon, CheckCircle2, MessageSquareWarning, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import {
  CAPA_STATUSES,
  COMPLAINT_STATUSES,
  formatCalendarDate,
  type CapaStatus,
  type ComplaintStatus,
  type NonconformityStatus,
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

interface CapaRow {
  id: string;
  capaCode: string;
  title: string;
  actionPlan: string;
  rootCauseSummary: string | null;
  ownerName: string;
  targetDate: string;
  effectivenessReviewNotes: string | null;
  verifiedEffectiveByName: string | null;
  status: CapaStatus;
}

interface NcRow {
  id: string;
  ncNumber: string;
  equipmentId: string | null;
  equipmentCode: string | null;
  equipmentName: string | null;
  equipmentStatus: string | null;
  sourceType: string;
  status: NonconformityStatus;
  severity: string;
  title: string;
  description: string;
  asFoundCondition: string | null;
  immediateContainment: string | null;
  impactAssessmentSummary: string | null;
  affectedRecordsScope: string | null;
  customerNotified: boolean;
  rootCauseAnalysis: string | null;
  releaseDecision: string | null;
  releasedByName: string | null;
  releasedAt: string | null;
  openedByName: string;
  openedAt: string;
  capas: CapaRow[];
}

interface ComplaintRow {
  id: string;
  complaintNumber: string;
  complainantName: string;
  complainantContact: string | null;
  receivedOn: string;
  summary: string;
  equipmentCode: string | null;
  investigationNotes: string | null;
  assignedToName: string | null;
  responseSentOn: string | null;
  resolutionSummary: string | null;
  closedByName: string | null;
  status: ComplaintStatus;
}

interface EquipmentOption {
  id: string;
  equipmentCode: string;
  name: string;
}

export function NonconformitiesClient({
  initialData,
  equipments,
  canCreate,
  canUpdate,
  canApproveRelease,
}: {
  initialData: { nonconformities: NcRow[]; complaints: ComplaintRow[] };
  equipments: EquipmentOption[];
  canCreate: boolean;
  canUpdate: boolean;
  canApproveRelease: boolean;
}) {
  const [tab, setTab] = useState<'nc' | 'complaints'>('nc');
  const [data, setData] = useState(initialData);
  const [selectedNcId, setSelectedNcId] = useState(initialData.nonconformities[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create NC form
  const [ncEqId, setNcEqId] = useState('');
  const [ncSource, setNcSource] = useState('OUT_OF_TOLERANCE');
  const [ncSeverity, setNcSeverity] = useState<'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL'>('HIGH');
  const [ncTitle, setNcTitle] = useState('');
  const [ncDesc, setNcDesc] = useState('');
  const [ncAsFound, setNcAsFound] = useState('');
  const [ncContain, setNcContain] = useState('');
  const [restrictEq, setRestrictEq] = useState(true);

  // Workflow update form
  const [impactSummary, setImpactSummary] = useState('');
  const [affectedScope, setAffectedScope] = useState('');
  const [rootCause, setRootCause] = useState('');
  const [customerNotified, setCustomerNotified] = useState(false);

  // CAPA create form
  const [capaTitle, setCapaTitle] = useState('');
  const [capaPlan, setCapaPlan] = useState('');
  const [capaTargetDate, setCapaTargetDate] = useState(() =>
    new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
  );

  // Release reauth
  const [releaseDecision, setReleaseDecision] = useState<
    'RELEASE_UNRESTRICTED' | 'RELEASE_RESTRICTED' | 'KEEP_OUT_OF_SERVICE' | 'RETIRE'
  >('RELEASE_UNRESTRICTED');
  const [restrictionText, setRestrictionText] = useState('');
  const [closureNotes, setClosureNotes] = useState('');
  const [releaseReauthOpen, setReleaseReauthOpen] = useState(false);

  // Complaint create
  const [compName, setCompName] = useState('');
  const [compContact, setCompContact] = useState('');
  const [compDate, setCompDate] = useState(new Date().toISOString().slice(0, 10));
  const [compEqId, setCompEqId] = useState('');
  const [compSummary, setCompSummary] = useState('');

  const selectedNc =
    data.nonconformities.find((n) => n.id === selectedNcId) ?? data.nonconformities[0] ?? null;

  async function reload() {
    const res = await apiRequest<{
      data: { nonconformities: NcRow[]; complaints: ComplaintRow[] };
    }>('/api/v1/nonconformities');
    if (res.ok) setData(res.data.data);
  }

  async function handleCreateNc(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: { id: string; ncNumber: string } }>(
      '/api/v1/nonconformities',
      {
        method: 'POST',
        body: {
          equipmentId: ncEqId || null,
          sourceType: ncSource,
          severity: ncSeverity,
          title: ncTitle.trim(),
          description: ncDesc.trim(),
          asFoundCondition: ncAsFound.trim() || null,
          immediateContainment: ncContain.trim() || null,
          restrictEquipment: Boolean(ncEqId) && restrictEq,
        },
      },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(
      `Nonconformity ${res.data.data.ncNumber} opened${ncEqId && restrictEq ? ' with automatic equipment containment (Out of Service)' : ''}.`,
    );
    setNcTitle('');
    setNcDesc('');
    setNcAsFound('');
    setNcContain('');
    await reload();
    setSelectedNcId(res.data.data.id);
  }

  async function handleSaveImpact(nc: NcRow) {
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/nonconformities', {
      method: 'PATCH',
      body: {
        id: nc.id,
        status: 'IMPACT_ASSESSMENT',
        impactAssessmentSummary: impactSummary.trim() || nc.impactAssessmentSummary,
        affectedRecordsScope: affectedScope.trim() || nc.affectedRecordsScope,
        rootCauseAnalysis: rootCause.trim() || nc.rootCauseAnalysis,
        customerNotified,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Updated impact assessment & root cause for ${nc.ncNumber}.`);
    await reload();
  }

  async function handleAddCapa(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedNc) return;
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: { capaCode: string } }>('/api/v1/capas', {
      method: 'POST',
      body: {
        nonconformityId: selectedNc.id,
        title: capaTitle.trim(),
        actionPlan: capaPlan.trim(),
        targetDate: capaTargetDate,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Corrective action ${res.data.data.capaCode} assigned.`);
    setCapaTitle('');
    setCapaPlan('');
    await reload();
  }

  async function handleCapaStatus(capaId: string, status: CapaStatus) {
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/capas', {
      method: 'PATCH',
      body: {
        id: capaId,
        status,
        effectivenessReviewNotes:
          status === 'VERIFIED_EFFECTIVE' ? 'Verified effective via review.' : undefined,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`CAPA status updated to ${status}.`);
    await reload();
  }

  async function executeRelease() {
    if (!selectedNc) return;
    setBusy(true);
    setError(null);
    const res = await apiRequest(`/api/v1/nonconformities/${selectedNc.id}/release`, {
      method: 'POST',
      body: {
        releaseDecision,
        restrictionText:
          releaseDecision === 'RELEASE_RESTRICTED' ? restrictionText.trim() || null : null,
        closureNotes: closureNotes.trim(),
      },
    });
    setBusy(false);
    setReleaseReauthOpen(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Release decision "${releaseDecision}" recorded and ${selectedNc.ncNumber} closed.`);
    setClosureNotes('');
    await reload();
  }

  async function handleCreateComplaint(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: { complaintNumber: string } }>('/api/v1/complaints', {
      method: 'POST',
      body: {
        complainantName: compName.trim(),
        complainantContact: compContact.trim() || null,
        receivedOn: compDate,
        summary: compSummary.trim(),
        equipmentId: compEqId || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Customer complaint ${res.data.data.complaintNumber} logged.`);
    setCompName('');
    setCompContact('');
    setCompSummary('');
    await reload();
  }

  async function handleUpdateComplaint(id: string, status: ComplaintStatus) {
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/complaints', {
      method: 'PATCH',
      body: {
        id,
        status,
        resolutionSummary:
          status === 'RESOLVED' || status === 'CLOSED'
            ? 'Reviewed, customer notified, and resolved per Clause 7.9.'
            : undefined,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Complaint updated to ${status}.`);
    await reload();
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="border-border flex gap-2 border-b">
        <button
          type="button"
          onClick={() => setTab('nc')}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
            tab === 'nc'
              ? 'border-royal text-royal-strong'
              : 'text-muted hover:text-navy border-transparent'
          }`}
        >
          Nonconformities &amp; CAPA ({data.nonconformities.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('complaints')}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
            tab === 'complaints'
              ? 'border-royal text-royal-strong'
              : 'text-muted hover:text-navy border-transparent'
          }`}
        >
          Complaints Register ({data.complaints.length})
        </button>
      </div>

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

      {tab === 'nc' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-5 lg:col-span-2">
            <div
              role="region"
              aria-label="Nonconformity and CAPA records table"
              tabIndex={0}
              className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
            >
              <table className="w-full text-left text-xs">
                <thead className="border-border bg-bg text-muted border-b uppercase">
                  <tr>
                    <th className="px-4 py-2.5 font-medium">NC #</th>
                    <th className="px-4 py-2.5 font-medium">Title / Equipment</th>
                    <th className="px-4 py-2.5 font-medium">Severity</th>
                    <th className="px-4 py-2.5 font-medium">Stage</th>
                    <th className="px-4 py-2.5 font-medium">CAPAs</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {data.nonconformities.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-muted px-4 py-6 text-center">
                        No nonconformities logged.
                      </td>
                    </tr>
                  ) : (
                    data.nonconformities.map((nc) => (
                      <tr
                        key={nc.id}
                        onClick={() => setSelectedNcId(nc.id)}
                        className={`cursor-pointer ${
                          nc.id === selectedNc?.id ? 'bg-royal/5' : 'hover:bg-bg/50'
                        }`}
                      >
                        <td className="text-royal-strong px-4 py-3 font-mono font-semibold">
                          {nc.ncNumber}
                        </td>
                        <td className="px-4 py-3">
                          <div className="text-navy font-medium">{nc.title}</div>
                          <div className="text-muted text-[11px]">
                            {nc.equipmentCode ?? 'General process'} · {nc.sourceType}
                          </div>
                        </td>
                        <td className="px-4 py-3 font-semibold">{nc.severity}</td>
                        <td className="text-navy px-4 py-3 font-medium">
                          {nc.status.replace(/_/g, ' ')}
                        </td>
                        <td className="text-navy px-4 py-3 tabular-nums">{nc.capas.length}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {selectedNc ? (
              <section className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-muted font-mono text-xs font-semibold">
                      {selectedNc.ncNumber} · Opened {selectedNc.openedAt.slice(0, 10)} by{' '}
                      {selectedNc.openedByName}
                    </span>
                    <h2 className="text-navy text-lg font-semibold">{selectedNc.title}</h2>
                  </div>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      selectedNc.status === 'CLOSED'
                        ? 'bg-status-ok-bg text-status-ok'
                        : 'bg-status-overdue-bg text-status-overdue'
                    }`}
                  >
                    {selectedNc.status.replace(/_/g, ' ')}
                  </span>
                </div>

                <dl className="grid gap-3 text-xs sm:grid-cols-2">
                  <div className="bg-bg rounded-lg p-3">
                    <dt className="text-muted font-medium">As-found &amp; Containment</dt>
                    <dd className="text-navy mt-1">
                      {selectedNc.asFoundCondition ?? selectedNc.description}
                      {selectedNc.immediateContainment
                        ? ` — Containment: ${selectedNc.immediateContainment}`
                        : ''}
                    </dd>
                  </div>
                  <div className="bg-bg rounded-lg p-3">
                    <dt className="text-muted font-medium">Previous Measurement Impact</dt>
                    <dd className="text-navy mt-1">
                      {selectedNc.impactAssessmentSummary ?? 'Pending technical impact review.'}
                      {selectedNc.affectedRecordsScope
                        ? ` Scope: ${selectedNc.affectedRecordsScope}`
                        : ''}
                    </dd>
                  </div>
                </dl>

                {canUpdate && selectedNc.status !== 'CLOSED' ? (
                  <div className="border-border bg-bg/40 flex flex-col gap-2 rounded-lg border p-3">
                    <h3 className="text-navy text-xs font-semibold">
                      Impact assessment &amp; root cause (Clause 7.10)
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <input
                        type="text"
                        placeholder={
                          selectedNc.impactAssessmentSummary ?? 'Impact on prior results…'
                        }
                        value={impactSummary}
                        onChange={(e) => setImpactSummary(e.target.value)}
                        className={inputClasses}
                      />
                      <input
                        type="text"
                        placeholder={
                          selectedNc.affectedRecordsScope ?? 'Affected lots / work orders…'
                        }
                        value={affectedScope}
                        onChange={(e) => setAffectedScope(e.target.value)}
                        className={inputClasses}
                      />
                    </div>
                    <div className="flex flex-wrap items-center gap-3">
                      <input
                        type="text"
                        placeholder={selectedNc.rootCauseAnalysis ?? 'Root cause analysis summary…'}
                        value={rootCause}
                        onChange={(e) => setRootCause(e.target.value)}
                        className={`${inputClasses} flex-1`}
                      />
                      <label className="text-navy flex items-center gap-1.5 text-xs">
                        <input
                          type="checkbox"
                          checked={customerNotified}
                          onChange={(e) => setCustomerNotified(e.target.checked)}
                          className="size-4 accent-royal"
                        />
                        Customer notified
                      </label>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSaveImpact(selectedNc)}
                        className={buttonClasses('secondary')}
                      >
                        Save assessment
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="border-border border-t pt-3">
                  <h3 className="text-navy mb-2 text-sm font-semibold">
                    Corrective actions (CAPA — Clause 8.7)
                  </h3>
                  {selectedNc.capas.length === 0 ? (
                    <p className="text-muted mb-3 text-xs">No CAPAs assigned yet.</p>
                  ) : (
                    <ul className="mb-3 space-y-2">
                      {selectedNc.capas.map((c) => (
                        <li
                          key={c.id}
                          className="border-border flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-xs"
                        >
                          <div>
                            <span className="text-royal-strong font-mono font-semibold">
                              {c.capaCode}
                            </span>{' '}
                            <strong className="text-navy">{c.title}</strong>
                            <p className="text-muted mt-0.5">
                              {c.actionPlan} · Owner: {c.ownerName} · Due:{' '}
                              {formatCalendarDate(c.targetDate)}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="bg-bg text-navy rounded-full px-2.5 py-0.5 font-semibold">
                              {c.status}
                            </span>
                            {canApproveRelease && c.status !== 'CLOSED' ? (
                              <select
                                aria-label={`Update CAPA ${c.capaCode} status`}
                                value={c.status}
                                onChange={(e) =>
                                  void handleCapaStatus(c.id, e.target.value as CapaStatus)
                                }
                                className={selectClasses}
                              >
                                {CAPA_STATUSES.map((st) => (
                                  <option key={st} value={st}>
                                    {st}
                                  </option>
                                ))}
                              </select>
                            ) : null}
                          </div>
                        </li>
                      ))}
                    </ul>
                  )}

                  {canUpdate && selectedNc.status !== 'CLOSED' ? (
                    <form
                      onSubmit={(e) => void handleAddCapa(e)}
                      className="grid gap-2 sm:grid-cols-4"
                    >
                      <input
                        type="text"
                        placeholder="CAPA title"
                        value={capaTitle}
                        onChange={(e) => setCapaTitle(e.target.value)}
                        className={inputClasses}
                        required
                      />
                      <input
                        type="text"
                        placeholder="Corrective action plan"
                        value={capaPlan}
                        onChange={(e) => setCapaPlan(e.target.value)}
                        className={`${inputClasses} sm:col-span-2`}
                        required
                      />
                      <div className="flex gap-2">
                        <input
                          type="date"
                          value={capaTargetDate}
                          onChange={(e) => setCapaTargetDate(e.target.value)}
                          className={inputClasses}
                          required
                        />
                        <button
                          type="submit"
                          disabled={busy}
                          className={buttonClasses('secondary')}
                        >
                          Assign
                        </button>
                      </div>
                    </form>
                  ) : null}
                </div>

                {canApproveRelease && selectedNc.status !== 'CLOSED' ? (
                  <div className="border-border flex flex-col gap-3 border-t pt-3">
                    <h3 className="text-navy text-sm font-semibold">
                      Authorized release decision (blocks release if open ineffective CAPAs remain)
                    </h3>
                    <div className="grid gap-2 sm:grid-cols-3">
                      <select
                        aria-label="Release decision"
                        value={releaseDecision}
                        onChange={(e) =>
                          setReleaseDecision(
                            e.target.value as
                              | 'RELEASE_UNRESTRICTED'
                              | 'RELEASE_RESTRICTED'
                              | 'KEEP_OUT_OF_SERVICE'
                              | 'RETIRE',
                          )
                        }
                        className={selectClasses}
                      >
                        <option value="RELEASE_UNRESTRICTED">Release unrestricted</option>
                        <option value="RELEASE_RESTRICTED">Release with restriction</option>
                        <option value="KEEP_OUT_OF_SERVICE">Keep Out of Service</option>
                        <option value="RETIRE">Retire equipment</option>
                      </select>
                      {releaseDecision === 'RELEASE_RESTRICTED' ? (
                        <input
                          type="text"
                          placeholder="Specific restriction scope…"
                          value={restrictionText}
                          onChange={(e) => setRestrictionText(e.target.value)}
                          className={inputClasses}
                        />
                      ) : null}
                      <input
                        type="text"
                        placeholder="Authorized closure & release rationale (min 5 chars)…"
                        value={closureNotes}
                        onChange={(e) => setClosureNotes(e.target.value)}
                        className={`${inputClasses} ${releaseDecision === 'RELEASE_RESTRICTED' ? '' : 'sm:col-span-2'}`}
                      />
                    </div>
                    <div>
                      <button
                        type="button"
                        disabled={busy || closureNotes.trim().length < 5}
                        onClick={() => setReleaseReauthOpen(true)}
                        className={buttonClasses('primary')}
                      >
                        <ShieldCheck size={14} aria-hidden="true" />
                        Authorize release &amp; close NC
                      </button>
                    </div>
                  </div>
                ) : selectedNc.releaseDecision ? (
                  <p className="bg-status-ok-bg text-status-ok flex items-center gap-2 rounded-lg p-3 text-xs font-medium">
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Decision: {selectedNc.releaseDecision} by {selectedNc.releasedByName ?? 'QA'} (
                    {selectedNc.releasedAt?.slice(0, 10)})
                  </p>
                ) : null}
              </section>
            ) : null}
          </div>

          {canCreate ? (
            <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
              <div className="mb-3 flex items-center gap-2">
                <AlertOctagon size={18} className="text-status-overdue" aria-hidden="true" />
                <h2 className="text-navy text-base font-semibold">Open nonconformity</h2>
              </div>
              <form onSubmit={(e) => void handleCreateNc(e)} className="flex flex-col gap-3">
                <FormField id="nc-eq" label="Affected instrument">
                  <select
                    id="nc-eq"
                    value={ncEqId}
                    onChange={(e) => setNcEqId(e.target.value)}
                    className={selectClasses}
                  >
                    <option value="">General laboratory process</option>
                    {equipments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.equipmentCode} — {e.name}
                      </option>
                    ))}
                  </select>
                </FormField>
                <div className="grid grid-cols-2 gap-2">
                  <FormField id="nc-src" label="Source">
                    <select
                      id="nc-src"
                      value={ncSource}
                      onChange={(e) => setNcSource(e.target.value)}
                      className={selectClasses}
                    >
                      <option value="OUT_OF_TOLERANCE">Out of tolerance</option>
                      <option value="ENV_EXCURSION">Env excursion</option>
                      <option value="AUDIT_FINDING">Audit finding</option>
                      <option value="MALFUNCTION">Malfunction</option>
                    </select>
                  </FormField>
                  <FormField id="nc-sev" label="Severity">
                    <select
                      id="nc-sev"
                      value={ncSeverity}
                      onChange={(e) =>
                        setNcSeverity(e.target.value as 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL')
                      }
                      className={selectClasses}
                    >
                      <option value="LOW">LOW</option>
                      <option value="MEDIUM">MEDIUM</option>
                      <option value="HIGH">HIGH</option>
                      <option value="CRITICAL">CRITICAL</option>
                    </select>
                  </FormField>
                </div>
                <FormField id="nc-title" label="Summary title" required>
                  <input
                    id="nc-title"
                    type="text"
                    value={ncTitle}
                    onChange={(e) => setNcTitle(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="nc-desc" label="Description" required>
                  <textarea
                    id="nc-desc"
                    value={ncDesc}
                    onChange={(e) => setNcDesc(e.target.value)}
                    className={textareaClasses}
                    required
                  />
                </FormField>
                <FormField id="nc-af" label="As-found condition">
                  <input
                    id="nc-af"
                    type="text"
                    value={ncAsFound}
                    onChange={(e) => setNcAsFound(e.target.value)}
                    className={inputClasses}
                  />
                </FormField>
                <FormField id="nc-contain" label="Immediate containment action">
                  <input
                    id="nc-contain"
                    type="text"
                    value={ncContain}
                    onChange={(e) => setNcContain(e.target.value)}
                    placeholder="Quarantined and tagged Out of Service"
                    className={inputClasses}
                  />
                </FormField>
                {ncEqId ? (
                  <label className="text-navy flex items-center gap-2 text-xs font-medium">
                    <input
                      type="checkbox"
                      checked={restrictEq}
                      onChange={(e) => setRestrictEq(e.target.checked)}
                      className="size-4 accent-royal"
                    />
                    Quarantine equipment (Out of Service) immediately
                  </label>
                ) : null}
                <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                  Record nonconformity
                </button>
              </form>
            </aside>
          ) : null}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div
            role="region"
            aria-label="Customer complaints register table"
            tabIndex={0}
            className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2 lg:col-span-2"
          >
            <table className="w-full text-left text-xs">
              <thead className="border-border bg-bg text-muted border-b uppercase">
                <tr>
                  <th className="px-4 py-2.5 font-medium">Complaint #</th>
                  <th className="px-4 py-2.5 font-medium">Complainant</th>
                  <th className="px-4 py-2.5 font-medium">Received</th>
                  <th className="px-4 py-2.5 font-medium">Summary</th>
                  <th className="px-4 py-2.5 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {data.complaints.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted px-4 py-6 text-center">
                      No complaints recorded.
                    </td>
                  </tr>
                ) : (
                  data.complaints.map((c) => (
                    <tr key={c.id}>
                      <td className="text-royal-strong px-4 py-3 font-mono font-semibold">
                        {c.complaintNumber}
                      </td>
                      <td className="text-navy px-4 py-3 font-medium">{c.complainantName}</td>
                      <td className="text-muted px-4 py-3 tabular-nums">
                        {formatCalendarDate(c.receivedOn)}
                      </td>
                      <td className="text-navy px-4 py-3">{c.summary}</td>
                      <td className="px-4 py-3">
                        {canUpdate ? (
                          <select
                            aria-label={`Complaint ${c.complaintNumber} status`}
                            value={c.status}
                            onChange={(e) =>
                              void handleUpdateComplaint(c.id, e.target.value as ComplaintStatus)
                            }
                            className={selectClasses}
                          >
                            {COMPLAINT_STATUSES.map((st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            ))}
                          </select>
                        ) : (
                          c.status
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {canCreate ? (
            <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
              <div className="mb-3 flex items-center gap-2">
                <MessageSquareWarning size={18} className="text-royal-strong" aria-hidden="true" />
                <h2 className="text-navy text-base font-semibold">Log customer complaint (7.9)</h2>
              </div>
              <form onSubmit={(e) => void handleCreateComplaint(e)} className="flex flex-col gap-3">
                <FormField id="cmp-name" label="Complainant / Client" required>
                  <input
                    id="cmp-name"
                    type="text"
                    value={compName}
                    onChange={(e) => setCompName(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="cmp-contact" label="Contact email / phone">
                  <input
                    id="cmp-contact"
                    type="text"
                    value={compContact}
                    onChange={(e) => setCompContact(e.target.value)}
                    className={inputClasses}
                  />
                </FormField>
                <FormField id="cmp-date" label="Received on" required>
                  <input
                    id="cmp-date"
                    type="date"
                    value={compDate}
                    onChange={(e) => setCompDate(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="cmp-eq" label="Related equipment">
                  <select
                    id="cmp-eq"
                    value={compEqId}
                    onChange={(e) => setCompEqId(e.target.value)}
                    className={selectClasses}
                  >
                    <option value="">None / General service</option>
                    {equipments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.equipmentCode} — {e.name}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="cmp-sum" label="Complaint summary" required>
                  <textarea
                    id="cmp-sum"
                    value={compSummary}
                    onChange={(e) => setCompSummary(e.target.value)}
                    className={textareaClasses}
                    required
                  />
                </FormField>
                <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                  Log complaint
                </button>
              </form>
            </aside>
          ) : null}
        </div>
      )}

      <ReauthDialog
        open={releaseReauthOpen}
        actionLabel={`authorize equipment release decision (${releaseDecision})`}
        onVerified={executeRelease}
        onCancel={() => setReleaseReauthOpen(false)}
      />
    </div>
  );
}
