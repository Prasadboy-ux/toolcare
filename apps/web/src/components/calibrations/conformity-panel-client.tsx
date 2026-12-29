'use client';

import { useState } from 'react';
import { DECISION_RULES, type DecisionRuleCode } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

export interface ConformityRow {
  readonly id: string;
  readonly decisionRule: DecisionRuleCode;
  readonly measuredValue: number;
  readonly unit: string;
  readonly lowerLimit: number | null;
  readonly upperLimit: number | null;
  readonly expandedUncertainty: number;
  readonly acceptanceLowerLimit: number | null;
  readonly acceptanceUpperLimit: number | null;
  readonly outcome: 'PASS' | 'FAIL' | 'INDETERMINATE';
  readonly statement: string;
  readonly rationale: string;
  readonly evaluatedByName: string;
  readonly evaluatedAt: string;
}

const RULE_LABELS: Record<DecisionRuleCode, string> = {
  SIMPLE_ACCEPTANCE: 'Simple acceptance (ILAC G8)',
  GUARD_BAND_U_MINUS_2U: 'Guard band U − 2U (ILAC G8)',
  GUARD_BAND_U_MINUS_1U: 'Guard band U − 1U (ILAC G8)',
  CONSUMER_RISK_GB: 'Consumer-risk guard band',
};

export function ConformityPanelClient({
  calibrationRecordId,
  initialRows,
  canEvaluate,
}: {
  calibrationRecordId: string;
  initialRows: ConformityRow[];
  canEvaluate: boolean;
}) {
  const [rows, setRows] = useState(initialRows);
  const [showForm, setShowForm] = useState(false);
  const [decisionRule, setDecisionRule] = useState<DecisionRuleCode>('GUARD_BAND_U_MINUS_2U');
  const [measuredValue, setMeasuredValue] = useState('');
  const [unit, setUnit] = useState('mm');
  const [lowerLimit, setLowerLimit] = useState('');
  const [upperLimit, setUpperLimit] = useState('');
  const [expandedUncertainty, setExpandedUncertainty] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const res = await apiRequest<{ data: ConformityRow[] }>(
      `/api/v1/conformity-evaluations?calibrationRecordId=${calibrationRecordId}`,
    );
    if (res.ok) setRows(res.data.data);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest('/api/v1/conformity-evaluations', {
      method: 'POST',
      body: {
        calibrationRecordId,
        decisionRule,
        measuredValue: Number(measuredValue),
        unit: unit.trim(),
        lowerLimit: lowerLimit.trim() ? Number(lowerLimit) : null,
        upperLimit: upperLimit.trim() ? Number(upperLimit) : null,
        expandedUncertainty: Number(expandedUncertainty),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setShowForm(false);
    setMeasuredValue('');
    setLowerLimit('');
    setUpperLimit('');
    setExpandedUncertainty('');
    await reload();
  }

  return (
    <section
      aria-label="Statement of conformity"
      className="border-border shadow-card flex max-w-4xl flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-navy text-base font-semibold">
            Statement of conformity (ISO/IEC 17025 7.8.6 / ILAC G8)
          </h2>
          <p className="text-muted text-xs">
            Append-only evaluations; independent of the calibration recorder; uncertainty is always
            included in the decision rule.
          </p>
        </div>
        {canEvaluate ? (
          <button
            type="button"
            onClick={() => setShowForm((v) => !v)}
            className={buttonClasses('secondary')}
          >
            Evaluate conformity
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-status-overdue text-xs font-medium">
          {error}
        </p>
      ) : null}

      {showForm ? (
        <form
          onSubmit={(e) => void handleSubmit(e)}
          className="bg-bg grid gap-3 rounded-lg p-4 sm:grid-cols-3"
        >
          <FormField id="conf-rule" label="Decision rule" required>
            <select
              id="conf-rule"
              value={decisionRule}
              onChange={(e) => setDecisionRule(e.target.value as DecisionRuleCode)}
              className={selectClasses}
            >
              {DECISION_RULES.map((r) => (
                <option key={r} value={r}>
                  {RULE_LABELS[r]}
                </option>
              ))}
            </select>
          </FormField>
          <FormField id="conf-measured" label="Measured value" required>
            <input
              id="conf-measured"
              type="number"
              step="any"
              value={measuredValue}
              onChange={(e) => setMeasuredValue(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="conf-unit" label="Unit" required>
            <input
              id="conf-unit"
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="conf-min" label="Lower specification limit">
            <input
              id="conf-min"
              type="number"
              step="any"
              value={lowerLimit}
              onChange={(e) => setLowerLimit(e.target.value)}
              className={inputClasses}
            />
          </FormField>
          <FormField id="conf-max" label="Upper specification limit">
            <input
              id="conf-max"
              type="number"
              step="any"
              value={upperLimit}
              onChange={(e) => setUpperLimit(e.target.value)}
              className={inputClasses}
            />
          </FormField>
          <FormField id="conf-u" label="Expanded uncertainty U" required>
            <input
              id="conf-u"
              type="number"
              step="any"
              min="0"
              value={expandedUncertainty}
              onChange={(e) => setExpandedUncertainty(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <div className="flex justify-end gap-2 sm:col-span-3">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className={buttonClasses('secondary')}
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className={buttonClasses('primary')}>
              {busy ? 'Evaluating…' : 'Store evaluation'}
            </button>
          </div>
        </form>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-muted text-xs">
          No conformity decision rule has been evaluated for this record. Certificate conformity
          statements cannot be generated until an independent evaluation is stored.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {rows.map((r) => (
            <li key={r.id} className="border-border rounded-lg border p-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={
                    r.outcome === 'PASS'
                      ? 'text-status-available font-semibold'
                      : r.outcome === 'FAIL'
                        ? 'text-status-overdue font-semibold'
                        : 'text-status-due font-semibold'
                  }
                >
                  {r.outcome}
                </span>
                <span className="text-navy font-medium">{RULE_LABELS[r.decisionRule]}</span>
                <span className="text-muted">
                  — {r.evaluatedByName} · {new Date(r.evaluatedAt).toLocaleString()}
                </span>
              </div>
              <p className="text-navy mt-1">{r.statement}</p>
              <p className="text-muted mt-1">{r.rationale}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
