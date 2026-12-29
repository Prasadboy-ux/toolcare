'use client';

import { ArrowRight, CheckCircle2, ClipboardList, Gauge } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import {
  CALIBRATION_STAGES,
  CALIBRATION_STAGE_LABELS,
  CALIBRATION_WORKFLOW_MODES,
  formatCalendarDate,
  type CalibrationStage,
  type CalibrationWorkflowMode,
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

interface EquipmentOption {
  id: string;
  equipmentCode: string;
  name: string;
}

interface ProviderOption {
  id: string;
  name: string;
  qualificationStatus: string;
}

interface RefStandardOption {
  id: string;
  standardCode: string;
  name: string;
}

interface CalibrationRequestRow {
  id: string;
  requestCode: string;
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  workflowMode: CalibrationWorkflowMode;
  currentStage: CalibrationStage;
  nextSuggestedStage: CalibrationStage | null;
  requestedByName: string;
  assignedProviderName: string | null;
  requestedDueDate: string | null;
  acceptanceRequirements: string;
  samplingRequired: boolean;
  samplingNotes: string | null;
  intakeCondition: string | null;
  storageLocationNote: string | null;
  dispatchTrackingRef: string | null;
  technicalReviewNotes: string | null;
  approvedByName: string | null;
  releasedByName: string | null;
  calibrationRecordId?: string | null;
  effectiveCalibrationRecordId?: string | null;
  effectiveCalibrationResult?: string | null;
  isRecordSuperseded?: boolean;
}

interface IntermediateCheckRow {
  id: string;
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  referenceStandardCode: string | null;
  checkedOn: string;
  checkedByName: string;
  checkMethod: string;
  measuredValue: number;
  referenceValue: number;
  unit: string;
  driftValue: number;
  toleranceLimit: number;
  passed: boolean;
  controlNotes: string | null;
}

export function CalibrationWorkflowClient({
  initialRequests,
  initialChecks,
  equipments,
  providers,
  standards,
  canSchedule,
  canRecord,
}: {
  initialRequests: CalibrationRequestRow[];
  initialChecks: IntermediateCheckRow[];
  equipments: EquipmentOption[];
  providers: ProviderOption[];
  standards: RefStandardOption[];
  canSchedule: boolean;
  canRecord: boolean;
}) {
  const [tab, setTab] = useState<'requests' | 'checks'>('requests');
  const [requests, setRequests] = useState(initialRequests);
  const [checks, setChecks] = useState(initialChecks);
  const [selectedRequestId, setSelectedRequestId] = useState<string>(initialRequests[0]?.id ?? '');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Request intake form state
  const [eqId, setEqId] = useState(equipments[0]?.id ?? '');
  const [workflowMode, setWorkflowMode] = useState<CalibrationWorkflowMode>('OUTSOURCED');
  const [providerId, setProviderId] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [acceptanceReq, setAcceptanceReq] = useState('');
  const [samplingRequired, setSamplingRequired] = useState(false);
  const [samplingNotes, setSamplingNotes] = useState('');
  const [intakeCondition, setIntakeCondition] = useState('');
  const [storageLocationNote, setStorageLocationNote] = useState('');

  // Stage transition state
  const [advanceNotes, setAdvanceNotes] = useState('');
  const [dispatchRef, setDispatchRef] = useState('');
  const [pendingReauthAction, setPendingReauthAction] = useState<(() => Promise<void>) | null>(
    null,
  );

  // Intermediate check form state
  const [chkEqId, setChkEqId] = useState(equipments[0]?.id ?? '');
  const [chkStdId, setChkStdId] = useState('');
  const [chkDate, setChkDate] = useState(new Date().toISOString().slice(0, 10));
  const [chkMethod, setChkMethod] = useState('');
  const [chkMeasured, setChkMeasured] = useState('');
  const [chkRef, setChkRef] = useState('');
  const [chkUnit, setChkUnit] = useState('mm');
  const [chkTol, setChkTol] = useState('');
  const [chkNotes, setChkNotes] = useState('');

  async function reloadRequests() {
    const res = await apiRequest<{ data: CalibrationRequestRow[] }>(
      '/api/v1/calibrations/requests',
    );
    if (res.ok) {
      setRequests(res.data.data);
      if (!selectedRequestId && res.data.data[0]) setSelectedRequestId(res.data.data[0].id);
    }
  }

  async function reloadChecks() {
    const res = await apiRequest<{ data: IntermediateCheckRow[] }>(
      '/api/v1/calibrations/intermediate-checks',
    );
    if (res.ok) setChecks(res.data.data);
  }

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    const res = await apiRequest<{ data: { id: string; requestCode: string } }>(
      '/api/v1/calibrations/requests',
      {
        method: 'POST',
        body: {
          equipmentId: eqId,
          workflowMode,
          assignedProviderId: providerId || null,
          requestedDueDate: dueDate || null,
          acceptanceRequirements: acceptanceReq.trim(),
          samplingRequired,
          samplingNotes: samplingNotes.trim() || null,
          intakeCondition: intakeCondition.trim() || null,
          storageLocationNote: storageLocationNote.trim() || null,
        },
      },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Calibration request ${res.data.data.requestCode} created.`);
    setAcceptanceReq('');
    setSamplingNotes('');
    setIntakeCondition('');
    setStorageLocationNote('');
    await reloadRequests();
    setSelectedRequestId(res.data.data.id);
  }

  async function handleAdvance(req: CalibrationRequestRow, targetStage: CalibrationStage) {
    setError(null);
    setNotice(null);
    setBusy(true);
    const res = await apiRequest(`/api/v1/calibrations/requests/${req.id}/advance`, {
      method: 'POST',
      body: {
        targetStage,
        notes: advanceNotes.trim() || null,
        dispatchTrackingRef: dispatchRef.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setPendingReauthAction(() => () => handleAdvance(req, targetStage));
        return;
      }
      setError(res.error.message);
      return;
    }
    setPendingReauthAction(null);
    setNotice(`Request ${req.requestCode} advanced to ${CALIBRATION_STAGE_LABELS[targetStage]}.`);
    setAdvanceNotes('');
    setDispatchRef('');
    await reloadRequests();
  }

  async function handleCreateCheck(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    const res = await apiRequest('/api/v1/calibrations/intermediate-checks', {
      method: 'POST',
      body: {
        equipmentId: chkEqId,
        referenceStandardId: chkStdId || null,
        checkedOn: chkDate,
        checkMethod: chkMethod.trim(),
        measuredValue: Number(chkMeasured),
        referenceValue: Number(chkRef),
        unit: chkUnit.trim(),
        toleranceLimit: Number(chkTol),
        controlNotes: chkNotes.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice('Intermediate verification check recorded.');
    setChkMethod('');
    setChkMeasured('');
    setChkRef('');
    setChkTol('');
    setChkNotes('');
    await reloadChecks();
  }

  const activeRequest = requests.find((r) => r.id === selectedRequestId) ?? requests[0] ?? null;

  return (
    <div className="flex flex-col gap-5">
      <div className="border-border flex gap-2 border-b">
        <button
          type="button"
          onClick={() => setTab('requests')}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
            tab === 'requests'
              ? 'border-royal text-royal-strong'
              : 'text-muted hover:text-navy border-transparent'
          }`}
        >
          12-Stage Calibration Workflow ({requests.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('checks')}
          className={`border-b-2 px-4 py-2.5 text-sm font-medium ${
            tab === 'checks'
              ? 'border-royal text-royal-strong'
              : 'text-muted hover:text-navy border-transparent'
          }`}
        >
          Intermediate Verification Checks ({checks.length})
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

      {tab === 'requests' ? (
        <div className="grid gap-6 lg:grid-cols-3">
          <div className="flex flex-col gap-5 lg:col-span-2">
            {activeRequest ? (
              <section className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <span className="text-muted font-mono text-xs font-semibold">
                      {activeRequest.requestCode} · {activeRequest.workflowMode.replace(/_/g, ' ')}
                    </span>
                    <h2 className="text-navy text-lg font-semibold">
                      <Link
                        href={`/equipment/${activeRequest.equipmentId}`}
                        className="text-royal-strong hover:underline"
                      >
                        {activeRequest.equipmentCode}
                      </Link>{' '}
                      — {activeRequest.equipmentName}
                    </h2>
                  </div>
                  <span className="bg-royal/10 text-royal-strong rounded-full px-3 py-1 text-xs font-semibold">
                    {CALIBRATION_STAGE_LABELS[activeRequest.currentStage]}
                  </span>
                </div>

                <ol
                  aria-label="Calibration 12-stage progress"
                  className="grid gap-1.5 sm:grid-cols-3 lg:grid-cols-4"
                >
                  {CALIBRATION_STAGES.map((stage, i) => {
                    const currentIdx = CALIBRATION_STAGES.indexOf(activeRequest.currentStage);
                    const done = i <= currentIdx;
                    return (
                      <li
                        key={stage}
                        className={`rounded-md border px-2.5 py-1.5 text-[11px] font-medium ${
                          stage === activeRequest.currentStage
                            ? 'border-royal bg-royal/10 text-royal-strong'
                            : done
                              ? 'border-status-ok/30 bg-status-ok-bg/60 text-status-ok'
                              : 'border-border bg-bg text-muted'
                        }`}
                      >
                        {CALIBRATION_STAGE_LABELS[stage]}
                      </li>
                    );
                  })}
                </ol>

                <dl className="grid gap-2 text-xs sm:grid-cols-2">
                  <div>
                    <dt className="text-muted">Acceptance requirements (Clause 7.1)</dt>
                    <dd className="text-navy mt-0.5">{activeRequest.acceptanceRequirements}</dd>
                  </div>
                  <div>
                    <dt className="text-muted">Provider / Due target</dt>
                    <dd className="text-navy mt-0.5">
                      {activeRequest.assignedProviderName ?? 'Internal lab'} ·{' '}
                      {activeRequest.requestedDueDate
                        ? formatCalendarDate(activeRequest.requestedDueDate)
                        : 'No target date'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Item intake &amp; storage (Clause 7.4)</dt>
                    <dd className="text-navy mt-0.5">
                      {activeRequest.intakeCondition ?? 'Not logged'} ·{' '}
                      {activeRequest.storageLocationNote ?? 'Standard bench'}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-muted">Dispatch tracking / Sampling</dt>
                    <dd className="text-navy mt-0.5">
                      {activeRequest.dispatchTrackingRef ?? '—'} ·{' '}
                      {activeRequest.samplingRequired
                        ? `Sampling: ${activeRequest.samplingNotes ?? 'Yes'}`
                        : 'No sampling'}
                    </dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-muted">Synchronized calibration record</dt>
                    <dd className="text-navy mt-0.5">
                      {activeRequest.effectiveCalibrationRecordId ? (
                        <Link
                          href={`/calibrations/${activeRequest.effectiveCalibrationRecordId}`}
                          className="text-royal-strong font-medium hover:underline"
                        >
                          View calibration record (
                          {activeRequest.effectiveCalibrationResult ?? 'RECORDED'}
                          {activeRequest.isRecordSuperseded ? ' · superseded chain active' : ''})
                        </Link>
                      ) : (
                        'Not yet linked to a recorded calibration execution'
                      )}
                    </dd>
                  </div>
                </dl>

                {canRecord && activeRequest.nextSuggestedStage ? (
                  <div className="border-border bg-bg/50 flex flex-col gap-3 rounded-lg border p-4">
                    <h3 className="text-navy text-xs font-semibold">Advance lifecycle stage</h3>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <input
                        type="text"
                        value={advanceNotes}
                        onChange={(e) => setAdvanceNotes(e.target.value)}
                        placeholder="Stage verification / technical review notes…"
                        className={inputClasses}
                      />
                      <input
                        type="text"
                        value={dispatchRef}
                        onChange={(e) => setDispatchRef(e.target.value)}
                        placeholder="Optional courier / RMA / intake tracking ref"
                        className={inputClasses}
                      />
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void handleAdvance(activeRequest, activeRequest.nextSuggestedStage!)
                        }
                        className={buttonClasses('primary')}
                      >
                        <ArrowRight size={14} aria-hidden="true" />
                        Advance to {CALIBRATION_STAGE_LABELS[activeRequest.nextSuggestedStage]}
                      </button>
                      {activeRequest.workflowMode === 'INTERNAL_CALIBRATION' &&
                      activeRequest.currentStage === 'CALIBRATION_PERFORMED' ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => void handleAdvance(activeRequest, 'TECHNICAL_REVIEWED')}
                          className={buttonClasses('secondary')}
                        >
                          Skip external cert → Technical review
                        </button>
                      ) : null}
                    </div>
                  </div>
                ) : null}
              </section>
            ) : null}

            <section
              aria-label="Calibration requests workflow table"
              tabIndex={0}
              className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
            >
              <table className="w-full text-left text-xs">
                <thead className="border-border bg-bg text-muted border-b uppercase">
                  <tr>
                    <th className="px-4 py-3 font-medium">Request</th>
                    <th className="px-4 py-3 font-medium">Equipment</th>
                    <th className="px-4 py-3 font-medium">Mode</th>
                    <th className="px-4 py-3 font-medium">Current stage</th>
                    <th className="px-4 py-3 font-medium">Target due</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {requests.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="text-muted px-4 py-8 text-center">
                        No calibration requests logged yet.
                      </td>
                    </tr>
                  ) : (
                    requests.map((r) => (
                      <tr
                        key={r.id}
                        onClick={() => setSelectedRequestId(r.id)}
                        className={`cursor-pointer transition-colors ${
                          r.id === activeRequest?.id ? 'bg-royal/5' : 'hover:bg-bg/50'
                        }`}
                      >
                        <td className="text-royal-strong px-4 py-3 font-mono font-semibold">
                          {r.requestCode}
                        </td>
                        <td className="text-navy px-4 py-3 font-medium">
                          {r.equipmentCode} · {r.equipmentName}
                        </td>
                        <td className="text-muted px-4 py-3">
                          {r.workflowMode.replace(/_/g, ' ')}
                        </td>
                        <td className="text-navy px-4 py-3 font-medium">
                          {CALIBRATION_STAGE_LABELS[r.currentStage]}
                        </td>
                        <td className="text-muted px-4 py-3 tabular-nums">
                          {r.requestedDueDate ? formatCalendarDate(r.requestedDueDate) : '—'}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </section>
          </div>

          <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <ClipboardList size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-base font-semibold">New calibration request</h2>
            </div>
            {!canSchedule ? (
              <p className="text-muted text-xs">
                Your role has read-only visibility into calibration requests.
              </p>
            ) : (
              <form onSubmit={(e) => void handleCreateRequest(e)} className="flex flex-col gap-3">
                <FormField id="cr-eq" label="Equipment" required>
                  <select
                    id="cr-eq"
                    value={eqId}
                    onChange={(e) => setEqId(e.target.value)}
                    className={selectClasses}
                    required
                  >
                    {equipments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.equipmentCode} — {e.name}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="cr-mode" label="Workflow mode" required>
                  <select
                    id="cr-mode"
                    value={workflowMode}
                    onChange={(e) => setWorkflowMode(e.target.value as CalibrationWorkflowMode)}
                    className={selectClasses}
                  >
                    {CALIBRATION_WORKFLOW_MODES.map((m) => (
                      <option key={m} value={m}>
                        {m.replace(/_/g, ' ')}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="cr-provider" label="Calibration provider">
                  <select
                    id="cr-provider"
                    value={providerId}
                    onChange={(e) => setProviderId(e.target.value)}
                    className={selectClasses}
                  >
                    <option value="">Internal laboratory</option>
                    {providers.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.qualificationStatus})
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="cr-due" label="Requested due date">
                  <input
                    id="cr-due"
                    type="date"
                    value={dueDate}
                    onChange={(e) => setDueDate(e.target.value)}
                    className={inputClasses}
                  />
                </FormField>
                <FormField id="cr-acc" label="Acceptance requirements (Clause 7.1)" required>
                  <textarea
                    id="cr-acc"
                    value={acceptanceReq}
                    onChange={(e) => setAcceptanceReq(e.target.value)}
                    placeholder="Measurement points, tolerance limits, and decision rule…"
                    className={textareaClasses}
                    required
                  />
                </FormField>
                <FormField id="cr-intake" label="Intake condition & storage (Clause 7.4)">
                  <input
                    id="cr-intake"
                    type="text"
                    value={intakeCondition}
                    onChange={(e) => setIntakeCondition(e.target.value)}
                    placeholder="Intact seals / Bench B2"
                    className={inputClasses}
                  />
                </FormField>
                <label className="text-navy flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={samplingRequired}
                    onChange={(e) => setSamplingRequired(e.target.checked)}
                    className="size-4 accent-royal"
                  />
                  Sampling plan applies (Clause 7.3)
                </label>
                {samplingRequired ? (
                  <input
                    type="text"
                    aria-label="Sampling procedure notes"
                    value={samplingNotes}
                    onChange={(e) => setSamplingNotes(e.target.value)}
                    placeholder="Sampling method / quantity details"
                    className={inputClasses}
                  />
                ) : null}
                <button type="submit" disabled={busy || !eqId} className={buttonClasses('primary')}>
                  {busy ? 'Creating…' : 'Create calibration request'}
                </button>
              </form>
            )}
          </aside>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-3">
          <div
            role="region"
            aria-label="Intermediate verification checks table"
            tabIndex={0}
            className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2 lg:col-span-2"
          >
            <table className="w-full text-left text-xs">
              <thead className="border-border bg-bg text-muted border-b uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Equipment</th>
                  <th className="px-4 py-3 font-medium">Method / Ref std</th>
                  <th className="px-4 py-3 font-medium">Measured vs Ref</th>
                  <th className="px-4 py-3 font-medium">Drift / Tol</th>
                  <th className="px-4 py-3 font-medium">Result</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {checks.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="text-muted px-4 py-8 text-center">
                      No intermediate checks recorded yet.
                    </td>
                  </tr>
                ) : (
                  checks.map((c) => (
                    <tr key={c.id}>
                      <td className="text-muted px-4 py-3 tabular-nums">
                        {formatCalendarDate(c.checkedOn)}
                      </td>
                      <td className="text-navy px-4 py-3 font-medium">{c.equipmentCode}</td>
                      <td className="text-navy px-4 py-3">
                        <div>{c.checkMethod}</div>
                        <div className="text-muted text-[11px]">
                          {c.referenceStandardCode ?? 'Direct check'}
                        </div>
                      </td>
                      <td className="text-navy px-4 py-3 tabular-nums">
                        {c.measuredValue} / {c.referenceValue} {c.unit}
                      </td>
                      <td className="text-muted px-4 py-3 tabular-nums">
                        ±{c.driftValue} (max {c.toleranceLimit} {c.unit})
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            c.passed
                              ? 'bg-status-ok-bg text-status-ok'
                              : 'bg-status-overdue-bg text-status-overdue'
                          }`}
                        >
                          <CheckCircle2 size={12} aria-hidden="true" />
                          {c.passed ? 'PASS' : 'EXCURSION'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <Gauge size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-base font-semibold">Record intermediate check</h2>
            </div>
            {!canRecord ? (
              <p className="text-muted text-xs">Requires calibration recording permissions.</p>
            ) : (
              <form onSubmit={(e) => void handleCreateCheck(e)} className="flex flex-col gap-3">
                <FormField id="ic-eq" label="Instrument" required>
                  <select
                    id="ic-eq"
                    value={chkEqId}
                    onChange={(e) => setChkEqId(e.target.value)}
                    className={selectClasses}
                  >
                    {equipments.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.equipmentCode} — {e.name}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="ic-std" label="Check standard">
                  <select
                    id="ic-std"
                    value={chkStdId}
                    onChange={(e) => setChkStdId(e.target.value)}
                    className={selectClasses}
                  >
                    <option value="">None</option>
                    {standards.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.standardCode} — {s.name}
                      </option>
                    ))}
                  </select>
                </FormField>
                <FormField id="ic-date" label="Checked on" required>
                  <input
                    id="ic-date"
                    type="date"
                    value={chkDate}
                    onChange={(e) => setChkDate(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="ic-method" label="Check method" required>
                  <input
                    id="ic-method"
                    type="text"
                    value={chkMethod}
                    onChange={(e) => setChkMethod(e.target.value)}
                    placeholder="e.g. Zero / Span gauge block check"
                    className={inputClasses}
                    required
                  />
                </FormField>
                <div className="grid grid-cols-2 gap-2">
                  <FormField id="ic-meas" label="Measured" required>
                    <input
                      id="ic-meas"
                      type="number"
                      step="any"
                      value={chkMeasured}
                      onChange={(e) => setChkMeasured(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                  <FormField id="ic-ref" label="Reference" required>
                    <input
                      id="ic-ref"
                      type="number"
                      step="any"
                      value={chkRef}
                      onChange={(e) => setChkRef(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <FormField id="ic-unit" label="Unit" required>
                    <input
                      id="ic-unit"
                      type="text"
                      value={chkUnit}
                      onChange={(e) => setChkUnit(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                  <FormField id="ic-tol" label="Max drift" required>
                    <input
                      id="ic-tol"
                      type="number"
                      step="any"
                      min="0.000001"
                      value={chkTol}
                      onChange={(e) => setChkTol(e.target.value)}
                      className={inputClasses}
                      required
                    />
                  </FormField>
                </div>
                <FormField id="ic-notes" label="Control chart notes">
                  <input
                    id="ic-notes"
                    type="text"
                    value={chkNotes}
                    onChange={(e) => setChkNotes(e.target.value)}
                    className={inputClasses}
                  />
                </FormField>
                <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                  Record check
                </button>
              </form>
            )}
          </aside>
        </div>
      )}

      <ReauthDialog
        open={pendingReauthAction !== null}
        actionLabel="complete independent workflow stage review, approval, or release"
        onVerified={async () => {
          const action = pendingReauthAction;
          setPendingReauthAction(null);
          if (action) await action();
        }}
        onCancel={() => setPendingReauthAction(null)}
      />
    </div>
  );
}
