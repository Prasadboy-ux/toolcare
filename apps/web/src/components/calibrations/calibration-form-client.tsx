'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { CALIBRATION_RESULTS, type CalibrationResult } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import {
  FormField,
  inputClasses,
  selectClasses,
  textareaClasses,
} from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface CalibrationFormClientProps {
  mode: 'create' | 'supersede';
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  supersedeRecordId?: string;
  defaultDate: string;
  certificates?: { id: string; originalFilename: string }[];
}

export function CalibrationFormClient({
  mode,
  equipmentId,
  equipmentCode,
  equipmentName,
  supersedeRecordId,
  defaultDate,
  certificates = [],
}: CalibrationFormClientProps) {
  const router = useRouter();
  const [performedOn, setPerformedOn] = useState(defaultDate);
  const [nextDueDate, setNextDueDate] = useState('');
  const [result, setResult] = useState<CalibrationResult>('PASS');
  const [restrictionDescription, setRestrictionDescription] = useState('');
  const [performedByType, setPerformedByType] = useState<'INTERNAL' | 'EXTERNAL'>('INTERNAL');
  const [performedByName, setPerformedByName] = useState('');
  const [calibrationStandard, setCalibrationStandard] = useState('');
  const [asFoundNotes, setAsFoundNotes] = useState('');
  const [asLeftNotes, setAsLeftNotes] = useState('');
  const [certificateId, setCertificateId] = useState('');
  const [certificateNumber, setCertificateNumber] = useState('');
  const [temperatureC, setTemperatureC] = useState('');
  const [humidityPct, setHumidityPct] = useState('');
  const [uncertaintySummary, setUncertaintySummary] = useState('');
  const [decisionRule, setDecisionRule] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!performedOn || !performedByName.trim()) {
      setError('Calibration date and performer name are required.');
      return;
    }
    if (result === 'CONDITIONAL_RESTRICTED_USE' && !restrictionDescription.trim()) {
      setError('Restriction description is required for Conditional (Restricted Use) results.');
      return;
    }

    setSaving(true);
    const endpoint =
      mode === 'supersede'
        ? `/api/v1/calibrations/${supersedeRecordId}/supersede`
        : `/api/v1/equipment/${equipmentId}/calibrations`;

    const res = await apiRequest<{ data: { id: string; investigationId: string | null } }>(
      endpoint,
      {
        method: 'POST',
        body: {
          performedOn,
          nextDueDate: nextDueDate || null,
          result,
          restrictionDescription:
            result === 'CONDITIONAL_RESTRICTED_USE' ? restrictionDescription.trim() : null,
          performedByType,
          performedByName: performedByName.trim(),
          calibrationStandard: calibrationStandard.trim() || null,
          asFoundNotes: asFoundNotes.trim() || null,
          asLeftNotes: asLeftNotes.trim() || null,
          certificateId: certificateId || null,
          certificateNumber: certificateNumber.trim() || null,
          temperatureC: temperatureC.trim() ? Number(temperatureC) : null,
          humidityPct: humidityPct.trim() ? Number(humidityPct) : null,
          uncertaintySummary: uncertaintySummary.trim() || null,
          decisionRule: decisionRule.trim() || null,
        },
      },
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.push(`/calibrations/${res.data.data.id}`);
    router.refresh();
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      className="border-border shadow-card flex max-w-3xl flex-col gap-5 rounded-(--radius-card) border bg-white p-6"
    >
      <p className="text-muted text-sm">
        Instrument: <span className="text-navy font-mono font-semibold">{equipmentCode}</span> —{' '}
        <span className="text-navy font-medium">{equipmentName}</span>
      </p>

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="cal-performed-on" label="Performed on" required>
          <input
            id="cal-performed-on"
            type="date"
            value={performedOn}
            onChange={(e) => setPerformedOn(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField
          id="cal-next-due"
          label="Next due date"
          helper="Leave blank to calculate from the equipment calibration interval."
        >
          <input
            id="cal-next-due"
            type="date"
            value={nextDueDate}
            onChange={(e) => setNextDueDate(e.target.value)}
            className={inputClasses}
          />
        </FormField>

        <FormField id="cal-result" label="Calibration result" required>
          <select
            id="cal-result"
            value={result}
            onChange={(e) => setResult(e.target.value as CalibrationResult)}
            className={selectClasses}
          >
            {CALIBRATION_RESULTS.map((r) => (
              <option key={r} value={r}>
                {r === 'CONDITIONAL_RESTRICTED_USE' ? 'Conditional (Restricted Use)' : r}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="cal-by-type" label="Performed by" required>
          <select
            id="cal-by-type"
            value={performedByType}
            onChange={(e) => setPerformedByType(e.target.value as 'INTERNAL' | 'EXTERNAL')}
            className={selectClasses}
          >
            <option value="INTERNAL">Internal</option>
            <option value="EXTERNAL">External lab</option>
          </select>
        </FormField>

        <FormField id="cal-by-name" label="Technician / Lab name" required>
          <input
            id="cal-by-name"
            type="text"
            value={performedByName}
            onChange={(e) => setPerformedByName(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="cal-standard" label="Reference standard">
          <input
            id="cal-standard"
            type="text"
            value={calibrationStandard}
            onChange={(e) => setCalibrationStandard(e.target.value)}
            className={inputClasses}
          />
        </FormField>
      </div>

      {result === 'CONDITIONAL_RESTRICTED_USE' ? (
        <FormField
          id="cal-restriction"
          label="Restriction description"
          helper="Required. This warning is displayed everywhere the instrument appears and opens an investigation."
          required
        >
          <textarea
            id="cal-restriction"
            value={restrictionDescription}
            onChange={(e) => setRestrictionDescription(e.target.value)}
            className={textareaClasses}
            required
          />
        </FormField>
      ) : null}

      {result === 'FAIL' ? (
        <p className="bg-status-out-bg text-status-out rounded-lg p-3 text-sm font-medium">
          Recording a FAIL result immediately sets this instrument to Out of Service and opens an
          Investigation requiring QA Manager or Administrator release.
        </p>
      ) : null}

      <FormField id="cal-cert" label="Link uploaded certificate (optional)">
        <select
          id="cal-cert"
          value={certificateId}
          onChange={(e) => setCertificateId(e.target.value)}
          className={selectClasses}
        >
          <option value="">No certificate linked</option>
          {certificates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.originalFilename}
            </option>
          ))}
        </select>
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="cal-cert-number" label="Certificate number">
          <input
            id="cal-cert-number"
            type="text"
            value={certificateNumber}
            onChange={(e) => setCertificateNumber(e.target.value)}
            className={inputClasses}
          />
        </FormField>
        <FormField id="cal-decision-rule" label="Decision rule (ISO/IEC 17025 7.8.6)">
          <input
            id="cal-decision-rule"
            type="text"
            value={decisionRule}
            onChange={(e) => setDecisionRule(e.target.value)}
            placeholder="e.g. SIMPLE_ACCEPTANCE / guard band"
            className={inputClasses}
          />
        </FormField>
        <FormField id="cal-temp" label="Temperature (°C)">
          <input
            id="cal-temp"
            type="number"
            step="any"
            min="-100"
            max="200"
            value={temperatureC}
            onChange={(e) => setTemperatureC(e.target.value)}
            className={inputClasses}
          />
        </FormField>
        <FormField id="cal-humidity" label="Relative humidity (%)">
          <input
            id="cal-humidity"
            type="number"
            step="any"
            min="0"
            max="100"
            value={humidityPct}
            onChange={(e) => setHumidityPct(e.target.value)}
            className={inputClasses}
          />
        </FormField>
      </div>

      <FormField
        id="cal-uncertainty"
        label="Expanded measurement uncertainty summary"
        helper="e.g. U = 0.006 mm (k = 2, ~95% confidence)"
      >
        <input
          id="cal-uncertainty"
          type="text"
          value={uncertaintySummary}
          onChange={(e) => setUncertaintySummary(e.target.value)}
          className={inputClasses}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="cal-as-found" label="As-found notes">
          <textarea
            id="cal-as-found"
            value={asFoundNotes}
            onChange={(e) => setAsFoundNotes(e.target.value)}
            className={textareaClasses}
          />
        </FormField>
        <FormField id="cal-as-left" label="As-left notes">
          <textarea
            id="cal-as-left"
            value={asLeftNotes}
            onChange={(e) => setAsLeftNotes(e.target.value)}
            className={textareaClasses}
          />
        </FormField>
      </div>

      <div className="flex justify-end gap-3">
        <button type="button" onClick={() => router.back()} className={buttonClasses('secondary')}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={buttonClasses('primary')}>
          {saving
            ? 'Saving…'
            : mode === 'supersede'
              ? 'Save superseding record'
              : 'Record calibration'}
        </button>
      </div>
    </form>
  );
}
