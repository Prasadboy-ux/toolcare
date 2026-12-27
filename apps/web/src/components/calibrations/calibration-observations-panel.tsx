'use client';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

export interface ObservationRow {
  id: string;
  pointLabel: string;
  nominalValue: number;
  measuredValue: number;
  measurementError: number;
  unit: string;
  toleranceMin: number | null;
  toleranceMax: number | null;
  expandedUncertainty: number | null;
  passed: boolean;
  notes: string | null;
}

export function CalibrationObservationsPanel({
  calibrationRecordId,
  initialRows,
  canRecord,
}: {
  calibrationRecordId: string;
  initialRows: ObservationRow[];
  canRecord: boolean;
}) {
  const [rows, setRows] = useState(initialRows);
  const [showAdd, setShowAdd] = useState(false);
  const [pointLabel, setPointLabel] = useState('');
  const [nominal, setNominal] = useState('');
  const [measured, setMeasured] = useState('');
  const [unit, setUnit] = useState('');
  const [tolMin, setTolMin] = useState('');
  const [tolMax, setTolMax] = useState('');
  const [unc, setUnc] = useState('');
  const [passed, setPassed] = useState(true);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function reload() {
    const res = await apiRequest<{ data: ObservationRow[] }>(
      `/api/v1/calibrations/${calibrationRecordId}/observations`,
    );
    if (res.ok) setRows(res.data.data);
  }

  async function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest(`/api/v1/calibrations/${calibrationRecordId}/observations`, {
      method: 'POST',
      body: {
        pointLabel: pointLabel.trim(),
        nominalValue: Number(nominal),
        measuredValue: Number(measured),
        unit: unit.trim(),
        toleranceMin: tolMin.trim() ? Number(tolMin) : null,
        toleranceMax: tolMax.trim() ? Number(tolMax) : null,
        expandedUncertainty: unc.trim() ? Number(unc) : null,
        passed,
        notes: notes.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setShowAdd(false);
    setPointLabel('');
    setNominal('');
    setMeasured('');
    await reload();
  }

  return (
    <section
      aria-label="Technical measurement observations"
      className="border-border shadow-card flex max-w-4xl flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-navy text-base font-semibold">
            Technical measurement observations (ISO 7.5)
          </h2>
          <p className="text-muted text-xs">
            Append-only original measurement points linked to this calibration record.
          </p>
        </div>
        {canRecord ? (
          <button
            type="button"
            onClick={() => setShowAdd((v) => !v)}
            className={buttonClasses('secondary')}
          >
            <Plus size={14} aria-hidden="true" />
            Add observation point
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-status-overdue text-xs font-medium">
          {error}
        </p>
      ) : null}

      {showAdd ? (
        <form
          onSubmit={(e) => void handleAdd(e)}
          className="bg-bg grid gap-3 rounded-lg p-4 sm:grid-cols-4"
        >
          <FormField id="ob-pt" label="Test point" required>
            <input
              id="ob-pt"
              type="text"
              value={pointLabel}
              onChange={(e) => setPointLabel(e.target.value)}
              placeholder="10.000 V DC"
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="ob-nom" label="Nominal" required>
            <input
              id="ob-nom"
              type="number"
              step="any"
              value={nominal}
              onChange={(e) => setNominal(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="ob-meas" label="Measured" required>
            <input
              id="ob-meas"
              type="number"
              step="any"
              value={measured}
              onChange={(e) => setMeasured(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="ob-unit" label="Unit" required>
            <input
              id="ob-unit"
              type="text"
              value={unit}
              onChange={(e) => setUnit(e.target.value)}
              placeholder="V"
              className={inputClasses}
              required
            />
          </FormField>
          <FormField id="ob-tmin" label="Tolerance min">
            <input
              id="ob-tmin"
              type="number"
              step="any"
              value={tolMin}
              onChange={(e) => setTolMin(e.target.value)}
              className={inputClasses}
            />
          </FormField>
          <FormField id="ob-tmax" label="Tolerance max">
            <input
              id="ob-tmax"
              type="number"
              step="any"
              value={tolMax}
              onChange={(e) => setTolMax(e.target.value)}
              className={inputClasses}
            />
          </FormField>
          <FormField id="ob-unc" label="Expanded U">
            <input
              id="ob-unc"
              type="number"
              step="any"
              min="0"
              value={unc}
              onChange={(e) => setUnc(e.target.value)}
              className={inputClasses}
            />
          </FormField>
          <FormField id="ob-notes" label="Notes">
            <input
              id="ob-notes"
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className={inputClasses}
            />
          </FormField>
          <label className="text-navy flex items-center gap-2 text-xs sm:col-span-2">
            <input type="checkbox" checked={passed} onChange={(e) => setPassed(e.target.checked)} />
            Point meets acceptance criteria
          </label>
          <div className="flex justify-end gap-2 sm:col-span-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className={buttonClasses('secondary')}
            >
              Cancel
            </button>
            <button type="submit" disabled={busy} className={buttonClasses('primary')}>
              Record point
            </button>
          </div>
        </form>
      ) : null}

      {rows.length === 0 ? (
        <p className="text-muted text-xs">No discrete measurement points recorded yet.</p>
      ) : (
        <div className="overflow-auto">
          <table className="w-full border-separate border-spacing-0 text-left text-xs">
            <thead>
              <tr>
                <th className="border-border border-b px-3 py-2 font-semibold text-muted">Point</th>
                <th className="border-border border-b px-3 py-2 text-right font-semibold text-muted">
                  Nominal
                </th>
                <th className="border-border border-b px-3 py-2 text-right font-semibold text-muted">
                  Measured
                </th>
                <th className="border-border border-b px-3 py-2 text-right font-semibold text-muted">
                  Error
                </th>
                <th className="border-border border-b px-3 py-2 text-right font-semibold text-muted">
                  Expanded U
                </th>
                <th className="border-border border-b px-3 py-2 font-semibold text-muted">
                  Result
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td className="border-border text-navy border-b px-3 py-2 font-medium">
                    {r.pointLabel}
                  </td>
                  <td className="border-border text-navy border-b px-3 py-2 text-right tabular-nums">
                    {r.nominalValue} {r.unit}
                  </td>
                  <td className="border-border text-navy border-b px-3 py-2 text-right tabular-nums">
                    {r.measuredValue} {r.unit}
                  </td>
                  <td className="border-border text-navy border-b px-3 py-2 text-right tabular-nums">
                    {r.measurementError >= 0 ? `+${r.measurementError}` : r.measurementError}
                  </td>
                  <td className="border-border text-muted border-b px-3 py-2 text-right tabular-nums">
                    {r.expandedUncertainty !== null ? `±${r.expandedUncertainty}` : '—'}
                  </td>
                  <td className="border-border border-b px-3 py-2 font-semibold">
                    <span className={r.passed ? 'text-status-available' : 'text-status-overdue'}>
                      {r.passed ? 'PASS' : 'FAIL'}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
