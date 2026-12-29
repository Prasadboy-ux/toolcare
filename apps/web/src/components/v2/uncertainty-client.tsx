'use client';

import {
  Calculator,
  CheckCircle2,
  Download,
  GitCommitHorizontal,
  Plus,
  Printer,
  Trash2,
} from 'lucide-react';
import { useState } from 'react';
import {
  PROBABILITY_DISTRIBUTIONS,
  UNCERTAINTY_COMPONENT_TYPES,
  type ProbabilityDistribution,
  type UncertaintyComponentType,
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

interface BudgetComponentDto {
  id: string;
  symbol: string;
  description: string;
  componentType: UncertaintyComponentType;
  distribution: ProbabilityDistribution;
  inputValue: number;
  unit: string;
  divisor: number;
  sensitivityCoeff: number;
  degreesOfFreedom: number | null;
  standardUncertainty: number;
  contributionPct: number;
  sourceReference: string | null;
}

interface UncertaintyBudgetDto {
  id: string;
  budgetCode: string;
  title: string;
  measurand: string;
  unit: string;
  equipmentCode: string | null;
  methodProcedureRef: string;
  calculationMethodology: string;
  combinedUncertainty: number;
  effectiveDof: number;
  coverageFactorK: number;
  coverageProbabilityPct: number;
  expandedUncertainty: number;
  versionNumber: number;
  status: string;
  preparedByName: string;
  approvedByName: string | null;
  approvedAt: string | null;
  notes: string | null;
  correlationAssumption?: string;
  correlations?: {
    symbolA: string;
    symbolB: string;
    coefficientR: number;
    covarianceContribution: number;
    justification: string | null;
  }[];
  components: BudgetComponentDto[];
}

interface CorrelationDraft {
  symbolA: string;
  symbolB: string;
  coefficientR: string;
  justification: string;
}

interface ComponentDraft {
  symbol: string;
  description: string;
  componentType: UncertaintyComponentType;
  distribution: ProbabilityDistribution;
  inputValue: string;
  unit: string;
  divisor: string;
  sensitivityCoeff: string;
  degreesOfFreedom: string;
  sourceReference: string;
}

interface EquipmentOption {
  id: string;
  equipmentCode: string;
  name: string;
}

const EMPTY_ROW = (unit: string): ComponentDraft => ({
  symbol: '',
  description: '',
  componentType: 'TYPE_B',
  distribution: 'RECTANGULAR',
  inputValue: '0.01',
  unit,
  divisor: '',
  sensitivityCoeff: '1',
  degreesOfFreedom: '',
  sourceReference: '',
});

export function UncertaintyClient({
  initialBudgets,
  equipments,
  canCreate,
  canApprove,
}: {
  initialBudgets: UncertaintyBudgetDto[];
  equipments: EquipmentOption[];
  canCreate: boolean;
  canApprove: boolean;
}) {
  const [budgets, setBudgets] = useState(initialBudgets);
  const [selectedId, setSelectedId] = useState(initialBudgets[0]?.id ?? '');
  const [builderOpen, setBuilderOpen] = useState(initialBudgets.length === 0 && canCreate);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [approveTargetId, setApproveTargetId] = useState<string | null>(null);

  // Builder form state
  const [budgetCode, setBudgetCode] = useState('');
  const [title, setTitle] = useState('');
  const [measurand, setMeasurand] = useState('');
  const [unit, setUnit] = useState('mm');
  const [equipmentId, setEquipmentId] = useState('');
  const [methodRef, setMethodRef] = useState('');
  const [methodology, setMethodology] = useState(
    'GUM JCGM 100:2008 / ILAC P14:09/2020 combined standard uncertainty with Welch-Satterthwaite effective DOF',
  );
  const [coverageProb, setCoverageProb] = useState('95');
  const [hasUnsupportedCovariance, setHasUnsupportedCovariance] = useState(false);
  const [correlations, setCorrelations] = useState<CorrelationDraft[]>([]);
  const [rows, setRows] = useState<ComponentDraft[]>([
    {
      symbol: 'u_rep',
      description: 'Repeatability of readings (Type A)',
      componentType: 'TYPE_A',
      distribution: 'NORMAL',
      inputValue: '0.004',
      unit: 'mm',
      divisor: '1',
      sensitivityCoeff: '1',
      degreesOfFreedom: '9',
      sourceReference: '10 repeated measurements',
    },
    {
      symbol: 'u_res',
      description: 'Instrument display resolution half-width',
      componentType: 'TYPE_B',
      distribution: 'RECTANGULAR',
      inputValue: '0.005',
      unit: 'mm',
      divisor: '',
      sensitivityCoeff: '1',
      degreesOfFreedom: '',
      sourceReference: 'Manufacturer scale division',
    },
  ]);

  const activeBudget = budgets.find((b) => b.id === selectedId) ?? budgets[0] ?? null;

  async function reload() {
    const res = await apiRequest<{ data: UncertaintyBudgetDto[] }>('/api/v1/uncertainty/budgets');
    if (res.ok) {
      setBudgets(res.data.data);
      if (res.data.data[0] && !res.data.data.some((b) => b.id === selectedId)) {
        setSelectedId(res.data.data[0].id);
      }
    }
  }

  async function handleCreateBudget(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest<{ data: { id: string } }>('/api/v1/uncertainty/budgets', {
      method: 'POST',
      body: {
        budgetCode: budgetCode.trim().toUpperCase(),
        title: title.trim(),
        measurand: measurand.trim(),
        unit: unit.trim(),
        equipmentId: equipmentId || null,
        methodProcedureRef: methodRef.trim(),
        calculationMethodology: methodology.trim(),
        coverageProbabilityPct: Number(coverageProb) || 95,
        hasUnsupportedCovariance,
        correlations: correlations
          .filter((c) => c.symbolA.trim() && c.symbolB.trim())
          .map((c) => ({
            symbolA: c.symbolA.trim(),
            symbolB: c.symbolB.trim(),
            coefficientR: Number(c.coefficientR),
            justification: c.justification.trim() || null,
          })),
        components: rows.map((r) => ({
          symbol: r.symbol.trim(),
          description: r.description.trim(),
          componentType: r.componentType,
          distribution: r.distribution,
          inputValue: Number(r.inputValue),
          unit: r.unit.trim() || unit.trim(),
          divisor: r.divisor.trim() ? Number(r.divisor) : null,
          sensitivityCoeff: Number(r.sensitivityCoeff) || 1,
          degreesOfFreedom: r.degreesOfFreedom.trim() ? Number(r.degreesOfFreedom) : null,
          sourceReference: r.sourceReference.trim() || null,
        })),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(
      `Uncertainty budget ${budgetCode.trim().toUpperCase()} calculated and saved as DRAFT.`,
    );
    setBuilderOpen(false);
    setBudgetCode('');
    setTitle('');
    await reload();
    setSelectedId(res.data.data.id);
  }

  async function handleApprove(budgetId: string) {
    setBusy(true);
    setError(null);
    const res = await apiRequest(`/api/v1/uncertainty/budgets/${budgetId}/approve`, {
      method: 'POST',
    });
    setBusy(false);
    setApproveTargetId(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice('Uncertainty budget formally approved and immutably locked.');
    await reload();
  }

  async function handleCreateRevision(budget: UncertaintyBudgetDto) {
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: { id: string; versionNumber: number } }>(
      `/api/v1/uncertainty/budgets/${budget.id}/revise`,
      {
        method: 'POST',
        body: {
          notes: `Revised from v${budget.versionNumber}`,
          coverageProbabilityPct: budget.coverageProbabilityPct,
          correlations: (budget.correlations ?? []).map((c) => ({
            symbolA: c.symbolA,
            symbolB: c.symbolB,
            coefficientR: c.coefficientR,
            justification: c.justification,
          })),
          components: budget.components.map((c) => ({
            symbol: c.symbol,
            description: c.description,
            componentType: c.componentType,
            distribution: c.distribution,
            inputValue: c.inputValue,
            unit: c.unit,
            divisor: c.divisor,
            sensitivityCoeff: c.sensitivityCoeff,
            degreesOfFreedom: c.degreesOfFreedom,
            sourceReference: c.sourceReference,
          })),
        },
      },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Created revision v${res.data.data.versionNumber} in DRAFT status.`);
    await reload();
    setSelectedId(res.data.data.id);
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted text-sm">
          {budgets.length} measurement uncertainty budget revision(s) aligned to ILAC P14:09/2020.
        </p>
        {canCreate ? (
          <button
            type="button"
            onClick={() => setBuilderOpen((v) => !v)}
            className={buttonClasses('primary')}
          >
            <Calculator size={15} aria-hidden="true" />
            {builderOpen ? 'Close budget builder' : 'New uncertainty budget'}
          </button>
        ) : null}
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

      {builderOpen ? (
        <form
          onSubmit={(e) => void handleCreateBudget(e)}
          className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
        >
          <h2 className="text-navy text-base font-semibold">
            GUM / ILAC P14 uncertainty budget calculation
          </h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <FormField id="ub-code" label="Budget code" required>
              <input
                id="ub-code"
                type="text"
                value={budgetCode}
                onChange={(e) => setBudgetCode(e.target.value)}
                placeholder="UB-DIM-001"
                className={inputClasses}
                required
              />
            </FormField>
            <FormField id="ub-title" label="Budget title" required>
              <input
                id="ub-title"
                type="text"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Digital Caliper 0–150 mm Uncertainty"
                className={inputClasses}
                required
              />
            </FormField>
            <FormField id="ub-eq" label="Linked equipment">
              <select
                id="ub-eq"
                value={equipmentId}
                onChange={(e) => setEquipmentId(e.target.value)}
                className={selectClasses}
              >
                <option value="">General method budget</option>
                {equipments.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.equipmentCode} — {e.name}
                  </option>
                ))}
              </select>
            </FormField>
            <FormField id="ub-meas" label="Measurand" required>
              <input
                id="ub-meas"
                type="text"
                value={measurand}
                onChange={(e) => setMeasurand(e.target.value)}
                placeholder="Length indication error"
                className={inputClasses}
                required
              />
            </FormField>
            <FormField id="ub-unit" label="Target reporting unit" required>
              <input
                id="ub-unit"
                type="text"
                value={unit}
                onChange={(e) => setUnit(e.target.value)}
                placeholder="mm"
                className={inputClasses}
                required
              />
            </FormField>
            <FormField id="ub-method" label="Procedure reference" required>
              <input
                id="ub-method"
                type="text"
                value={methodRef}
                onChange={(e) => setMethodRef(e.target.value)}
                placeholder="SOP-CAL-01 Rev 2"
                className={inputClasses}
                required
              />
            </FormField>
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2">
              <FormField
                id="ub-methodology"
                label="Documented methodology & model equation"
                required
              >
                <textarea
                  id="ub-methodology"
                  value={methodology}
                  onChange={(e) => setMethodology(e.target.value)}
                  className={textareaClasses}
                  required
                />
              </FormField>
            </div>
            <FormField id="ub-prob" label="Coverage probability (%)">
              <input
                id="ub-prob"
                type="number"
                step="0.1"
                min="68"
                max="99.9"
                value={coverageProb}
                onChange={(e) => setCoverageProb(e.target.value)}
                className={inputClasses}
              />
            </FormField>
          </div>

          <div className="flex items-center justify-between pt-2">
            <h3 className="text-navy text-sm font-semibold">Uncertainty components</h3>
            <button
              type="button"
              onClick={() => setRows((prev) => [...prev, EMPTY_ROW(unit)])}
              className={buttonClasses('secondary')}
            >
              <Plus size={14} aria-hidden="true" />
              Add component
            </button>
          </div>

          <div
            role="region"
            aria-label="Uncertainty component inputs table"
            tabIndex={0}
            className="focus-visible:outline-royal overflow-x-auto focus-visible:outline-2"
          >
            <table className="w-full text-left text-xs">
              <thead className="border-border bg-bg text-muted border-b">
                <tr>
                  <th className="p-2">Symbol</th>
                  <th className="p-2">Description</th>
                  <th className="p-2">Type</th>
                  <th className="p-2">Distribution</th>
                  <th className="p-2">Value</th>
                  <th className="p-2">Unit</th>
                  <th className="p-2">Sens c_i</th>
                  <th className="p-2">DOF</th>
                  <th className="p-2">Source ref</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {rows.map((r, idx) => (
                  <tr key={idx}>
                    <td className="p-1.5">
                      <input
                        type="text"
                        aria-label={`Symbol ${idx + 1}`}
                        value={r.symbol}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, symbol: e.target.value } : x)),
                          )
                        }
                        className={`${inputClasses} w-20 font-mono`}
                        required
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        aria-label={`Description ${idx + 1}`}
                        value={r.description}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, description: e.target.value } : x,
                            ),
                          )
                        }
                        className={`${inputClasses} w-44`}
                        required
                      />
                    </td>
                    <td className="p-1.5">
                      <select
                        aria-label={`Type ${idx + 1}`}
                        value={r.componentType}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? {
                                    ...x,
                                    componentType: e.target.value as UncertaintyComponentType,
                                  }
                                : x,
                            ),
                          )
                        }
                        className={selectClasses}
                      >
                        {UNCERTAINTY_COMPONENT_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1.5">
                      <select
                        aria-label={`Distribution ${idx + 1}`}
                        value={r.distribution}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) =>
                              i === idx
                                ? { ...x, distribution: e.target.value as ProbabilityDistribution }
                                : x,
                            ),
                          )
                        }
                        className={selectClasses}
                      >
                        {PROBABILITY_DISTRIBUTIONS.map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        step="any"
                        min="0"
                        aria-label={`Value ${idx + 1}`}
                        value={r.inputValue}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, inputValue: e.target.value } : x,
                            ),
                          )
                        }
                        className={`${inputClasses} w-24`}
                        required
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        aria-label={`Unit ${idx + 1}`}
                        value={r.unit}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)),
                          )
                        }
                        className={`${inputClasses} w-16`}
                        required
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        step="any"
                        aria-label={`Sensitivity ${idx + 1}`}
                        value={r.sensitivityCoeff}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, sensitivityCoeff: e.target.value } : x,
                            ),
                          )
                        }
                        className={`${inputClasses} w-16`}
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="number"
                        aria-label={`DOF ${idx + 1}`}
                        value={r.degreesOfFreedom}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, degreesOfFreedom: e.target.value } : x,
                            ),
                          )
                        }
                        placeholder="INF"
                        className={`${inputClasses} w-16`}
                      />
                    </td>
                    <td className="p-1.5">
                      <input
                        type="text"
                        aria-label={`Source ${idx + 1}`}
                        value={r.sourceReference}
                        onChange={(e) =>
                          setRows((prev) =>
                            prev.map((x, i) =>
                              i === idx ? { ...x, sourceReference: e.target.value } : x,
                            ),
                          )
                        }
                        className={`${inputClasses} w-32`}
                      />
                    </td>
                    <td className="p-1.5">
                      {rows.length > 1 ? (
                        <button
                          type="button"
                          aria-label={`Remove row ${idx + 1}`}
                          onClick={() => setRows((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-status-overdue p-1 hover:opacity-80"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-border bg-bg/50 flex flex-col gap-3 rounded-lg border p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-navy text-xs font-semibold">
                Pairwise correlation terms r_ij (JCGM 100:2008 §5.2.2)
              </span>
              <button
                type="button"
                onClick={() =>
                  setCorrelations((prev) => [
                    ...prev,
                    {
                      symbolA: rows[0]?.symbol ?? '',
                      symbolB: rows[1]?.symbol ?? '',
                      coefficientR: '0',
                      justification: '',
                    },
                  ])
                }
                className={buttonClasses('secondary')}
              >
                <Plus size={14} aria-hidden="true" />
                Add correlation pair
              </button>
            </div>
            {correlations.length > 0 ? (
              <div className="grid gap-2">
                {correlations.map((corr, cIdx) => (
                  <div key={cIdx} className="grid gap-2 sm:grid-cols-4">
                    <input
                      type="text"
                      aria-label={`Correlation symbol A ${cIdx + 1}`}
                      placeholder="Symbol A"
                      value={corr.symbolA}
                      onChange={(e) =>
                        setCorrelations((prev) =>
                          prev.map((x, i) => (i === cIdx ? { ...x, symbolA: e.target.value } : x)),
                        )
                      }
                      className={inputClasses}
                    />
                    <input
                      type="text"
                      aria-label={`Correlation symbol B ${cIdx + 1}`}
                      placeholder="Symbol B"
                      value={corr.symbolB}
                      onChange={(e) =>
                        setCorrelations((prev) =>
                          prev.map((x, i) => (i === cIdx ? { ...x, symbolB: e.target.value } : x)),
                        )
                      }
                      className={inputClasses}
                    />
                    <input
                      type="number"
                      step="0.01"
                      min="-1"
                      max="1"
                      aria-label={`Correlation coefficient r ${cIdx + 1}`}
                      placeholder="r (-1..1)"
                      value={corr.coefficientR}
                      onChange={(e) =>
                        setCorrelations((prev) =>
                          prev.map((x, i) =>
                            i === cIdx ? { ...x, coefficientR: e.target.value } : x,
                          ),
                        )
                      }
                      className={inputClasses}
                    />
                    <div className="flex items-center gap-1">
                      <input
                        type="text"
                        aria-label={`Correlation justification ${cIdx + 1}`}
                        placeholder="Basis / shared ref standard"
                        value={corr.justification}
                        onChange={(e) =>
                          setCorrelations((prev) =>
                            prev.map((x, i) =>
                              i === cIdx ? { ...x, justification: e.target.value } : x,
                            ),
                          )
                        }
                        className={inputClasses}
                      />
                      <button
                        type="button"
                        aria-label={`Remove correlation ${cIdx + 1}`}
                        onClick={() => setCorrelations((prev) => prev.filter((_, i) => i !== cIdx))}
                        className="text-status-overdue p-1 hover:opacity-80"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-muted text-[11px]">
                No pairwise correlations defined — independent input quantities (r_ij = 0) will be
                assumed and documented.
              </p>
            )}
            <label className="text-navy flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={hasUnsupportedCovariance}
                onChange={(e) => setHasUnsupportedCovariance(e.target.checked)}
                className="size-4 accent-royal"
              />
              <span>
                Flag non-pairwise or nonlinear covariance requiring external Monte Carlo validation
                (blocks auto-evaluation)
              </span>
            </label>
          </div>

          <div className="flex justify-end gap-2">
            <button type="submit" disabled={busy} className={buttonClasses('primary')}>
              {busy ? 'Computing…' : 'Calculate & save budget'}
            </button>
          </div>
        </form>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        <section className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-4">
          <h2 className="text-navy mb-3 text-sm font-semibold">Saved budget register</h2>
          {budgets.length === 0 ? (
            <p className="text-muted text-xs">No uncertainty budgets recorded yet.</p>
          ) : (
            <ul className="space-y-2">
              {budgets.map((b) => (
                <li key={b.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(b.id)}
                    className={`w-full rounded-lg border p-3 text-left text-xs transition-colors ${
                      b.id === activeBudget?.id
                        ? 'border-royal bg-royal/5'
                        : 'border-border hover:bg-bg/50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-navy font-mono font-semibold">
                        {b.budgetCode} v{b.versionNumber}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                          b.status === 'APPROVED'
                            ? 'bg-status-ok-bg text-status-ok'
                            : 'bg-status-due-bg text-status-due'
                        }`}
                      >
                        {b.status}
                      </span>
                    </div>
                    <p className="text-navy mt-1 font-medium">{b.title}</p>
                    <p className="text-muted mt-0.5 tabular-nums">
                      U = ±{b.expandedUncertainty.toPrecision(4)} {b.unit} (k=
                      {b.coverageFactorK.toFixed(2)})
                    </p>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>

        {activeBudget ? (
          <section className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5 lg:col-span-2">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <span className="text-muted font-mono text-xs font-semibold">
                  {activeBudget.budgetCode} · Version {activeBudget.versionNumber} ·{' '}
                  {activeBudget.status}
                </span>
                <h2 className="text-navy text-lg font-semibold">{activeBudget.title}</h2>
                <p className="text-muted text-xs">
                  Measurand: {activeBudget.measurand} · Method: {activeBudget.methodProcedureRef}
                </p>
              </div>
              <div className="flex flex-wrap gap-2 print:hidden">
                <a
                  href={`/api/v1/uncertainty/budgets/${activeBudget.id}/export?format=csv`}
                  className={buttonClasses('secondary')}
                >
                  <Download size={14} aria-hidden="true" />
                  Export CSV
                </a>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className={buttonClasses('secondary')}
                >
                  <Printer size={14} aria-hidden="true" />
                  Print
                </button>
                {canCreate ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreateRevision(activeBudget)}
                    className={buttonClasses('secondary')}
                  >
                    <GitCommitHorizontal size={14} aria-hidden="true" />
                    New revision
                  </button>
                ) : null}
                {canApprove && activeBudget.status === 'DRAFT' ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setApproveTargetId(activeBudget.id)}
                    className={buttonClasses('primary')}
                  >
                    <CheckCircle2 size={14} aria-hidden="true" />
                    Approve &amp; lock
                  </button>
                ) : null}
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-4">
              <div className="bg-bg rounded-lg p-3">
                <p className="text-muted text-[11px]">Combined standard u_c</p>
                <p className="text-navy mt-1 text-base font-semibold tabular-nums">
                  {activeBudget.combinedUncertainty.toPrecision(4)} {activeBudget.unit}
                </p>
              </div>
              <div className="bg-bg rounded-lg p-3">
                <p className="text-muted text-[11px]">Effective DOF v_eff</p>
                <p className="text-navy mt-1 text-base font-semibold tabular-nums">
                  {activeBudget.effectiveDof >= 10_000 ? '∞' : activeBudget.effectiveDof.toFixed(1)}
                </p>
              </div>
              <div className="bg-bg rounded-lg p-3">
                <p className="text-muted text-[11px]">
                  Coverage k ({activeBudget.coverageProbabilityPct}%)
                </p>
                <p className="text-navy mt-1 text-base font-semibold tabular-nums">
                  {activeBudget.coverageFactorK.toFixed(3)}
                </p>
              </div>
              <div className="bg-royal/10 rounded-lg p-3">
                <p className="text-royal-strong text-[11px] font-medium">Expanded U</p>
                <p className="text-royal-strong mt-1 text-base font-semibold tabular-nums">
                  ±{activeBudget.expandedUncertainty.toPrecision(4)} {activeBudget.unit}
                </p>
              </div>
            </div>

            <p className="bg-bg text-navy rounded-lg p-3 text-xs">
              <strong>Methodology:</strong> {activeBudget.calculationMethodology}
              <span className="text-muted mt-1 block">
                <strong>Correlation model:</strong>{' '}
                {activeBudget.correlationAssumption ??
                  'Independent input quantities assumed (r_ij = 0).'}
              </span>
            </p>
            {activeBudget.correlations && activeBudget.correlations.length > 0 ? (
              <div className="bg-bg/70 rounded-lg p-3 text-xs">
                <strong className="text-navy">Documented covariance pairs:</strong>
                <ul className="text-muted mt-1 space-y-1">
                  {activeBudget.correlations.map((c, idx) => (
                    <li key={idx}>
                      r({c.symbolA}, {c.symbolB}) = {c.coefficientR} · 2c_i c_j u_i u_j r ={' '}
                      {c.covarianceContribution.toExponential(3)}
                      {c.justification ? ` (${c.justification})` : ''}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            <div
              role="region"
              aria-label="Calculated uncertainty component contributions"
              tabIndex={0}
              className="focus-visible:outline-royal overflow-x-auto focus-visible:outline-2"
            >
              <table className="w-full text-left text-xs">
                <thead className="border-border bg-bg text-muted border-b uppercase">
                  <tr>
                    <th className="px-3 py-2 font-medium">Symbol</th>
                    <th className="px-3 py-2 font-medium">Component</th>
                    <th className="px-3 py-2 font-medium">Dist. / Type</th>
                    <th className="px-3 py-2 font-medium">u_i ({activeBudget.unit})</th>
                    <th className="px-3 py-2 font-medium">Variance %</th>
                  </tr>
                </thead>
                <tbody className="divide-border divide-y">
                  {activeBudget.components.map((c) => (
                    <tr key={c.id}>
                      <td className="text-navy px-3 py-2 font-mono font-semibold">{c.symbol}</td>
                      <td className="text-navy px-3 py-2">
                        <div>{c.description}</div>
                        <div className="text-muted text-[11px]">
                          Input: {c.inputValue} {c.unit} · div {c.divisor.toFixed(3)} ·{' '}
                          {c.sourceReference ?? 'Unspecified source'}
                        </div>
                      </td>
                      <td className="text-muted px-3 py-2">
                        {c.componentType} · {c.distribution}
                      </td>
                      <td className="text-navy px-3 py-2 font-mono tabular-nums">
                        {c.standardUncertainty.toPrecision(4)}
                      </td>
                      <td className="px-3 py-2 tabular-nums">
                        <div className="flex items-center gap-2">
                          <div className="bg-bg h-2 w-20 overflow-hidden rounded-full">
                            <div
                              className="bg-royal h-full"
                              style={{ width: `${Math.min(100, c.contributionPct)}%` }}
                            />
                          </div>
                          <span>{c.contributionPct.toFixed(1)}%</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="text-muted flex flex-wrap justify-between gap-2 border-t border-border pt-3 text-xs">
              <span>Prepared by: {activeBudget.preparedByName}</span>
              <span>
                Approval:{' '}
                {activeBudget.approvedByName
                  ? `${activeBudget.approvedByName} (${activeBudget.approvedAt?.slice(0, 10)})`
                  : 'Pending authorized technical review'}
              </span>
            </div>
          </section>
        ) : null}
      </div>

      <ReauthDialog
        open={approveTargetId !== null}
        actionLabel="formally approve and lock this measurement uncertainty budget"
        onVerified={async () => {
          if (approveTargetId) await handleApprove(approveTargetId);
        }}
        onCancel={() => setApproveTargetId(null)}
      />
    </div>
  );
}
