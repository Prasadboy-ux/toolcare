'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { CALIBRATION_WORKFLOW_MODES, type CalibrationWorkflowMode } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import {
  FormField,
  inputClasses,
  selectClasses,
  textareaClasses,
} from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface Option {
  id: string;
  name: string;
}

export interface EquipmentFormValues {
  id?: string;
  equipmentCode: string;
  name: string;
  categoryId: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  departmentId: string;
  locationId: string;
  measurementRange: string;
  resolution: string;
  accuracySpec: string;
  purchaseDate: string;
  calibrationRequired: boolean;
  calibrationIntervalDays: string;
  calibrationWorkflowMode: CalibrationWorkflowMode;
  intervalJustification: string;
  ilacG24ReviewDate: string;
  acceptanceCriteria: string;
  notes: string;
}

export function EquipmentFormClient({ initial }: { initial?: EquipmentFormValues }) {
  const router = useRouter();
  const isEdit = Boolean(initial?.id);

  const [values, setValues] = useState<EquipmentFormValues>(
    initial ?? {
      equipmentCode: '',
      name: '',
      categoryId: '',
      manufacturer: '',
      model: '',
      serialNumber: '',
      departmentId: '',
      locationId: '',
      measurementRange: '',
      resolution: '',
      accuracySpec: '',
      purchaseDate: '',
      calibrationRequired: true,
      calibrationIntervalDays: '365',
      calibrationWorkflowMode: 'OUTSOURCED',
      intervalJustification: '',
      ilacG24ReviewDate: '',
      acceptanceCriteria: '',
      notes: '',
    },
  );
  const [departments, setDepartments] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      apiRequest<{ data: Option[] }>('/api/v1/departments'),
      apiRequest<{ data: Option[] }>('/api/v1/locations'),
      apiRequest<{ data: Option[] }>('/api/v1/categories'),
    ]).then(([d, l, c]) => {
      if (cancelled) return;
      if (d.ok) setDepartments(d.data.data);
      if (l.ok) setLocations(l.data.data);
      if (c.ok) setCategories(c.data.data);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  function update<K extends keyof EquipmentFormValues>(key: K, value: EquipmentFormValues[K]) {
    setValues((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (
      (!isEdit && !values.equipmentCode.trim()) ||
      values.name.trim().length < 2 ||
      !values.categoryId ||
      !values.departmentId ||
      !values.locationId ||
      !values.manufacturer.trim() ||
      !values.model.trim() ||
      !values.serialNumber.trim() ||
      !values.acceptanceCriteria.trim()
    ) {
      setError('Complete all required fields including per-equipment acceptance criteria.');
      return;
    }

    const interval = values.calibrationRequired ? Number(values.calibrationIntervalDays) : null;
    if (values.calibrationRequired && (!Number.isInteger(interval) || (interval ?? 0) <= 0)) {
      setError('Enter a positive calibration interval in days.');
      return;
    }

    setSaving(true);
    const payload = {
      ...(isEdit ? {} : { equipmentCode: values.equipmentCode.trim().toUpperCase() }),
      name: values.name.trim(),
      categoryId: values.categoryId,
      manufacturer: values.manufacturer.trim(),
      model: values.model.trim(),
      serialNumber: values.serialNumber.trim(),
      departmentId: values.departmentId,
      locationId: values.locationId,
      measurementRange: values.measurementRange.trim() || null,
      resolution: values.resolution.trim() || null,
      accuracySpec: values.accuracySpec.trim() || null,
      purchaseDate: values.purchaseDate.trim() || null,
      calibrationRequired: values.calibrationRequired,
      calibrationIntervalDays: interval,
      calibrationWorkflowMode: values.calibrationWorkflowMode,
      intervalJustification: values.intervalJustification.trim() || null,
      ilacG24ReviewDate: values.ilacG24ReviewDate.trim() || null,
      acceptanceCriteria: values.acceptanceCriteria.trim(),
      notes: values.notes.trim() || null,
    };

    const res = isEdit
      ? await apiRequest<{ data: { id: string } }>(`/api/v1/equipment/${initial!.id}`, {
          method: 'PATCH',
          body: payload,
        })
      : await apiRequest<{ data: { id: string } }>('/api/v1/equipment', {
          method: 'POST',
          body: payload,
        });
    setSaving(false);

    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.push(`/equipment/${res.data.data.id}`);
    router.refresh();
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      noValidate
      className="border-border shadow-card flex max-w-4xl flex-col gap-5 rounded-(--radius-card) border bg-white p-6"
    >
      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField id="eq-code" label="Equipment code" required>
          <input
            id="eq-code"
            type="text"
            value={values.equipmentCode}
            disabled={isEdit}
            onChange={(e) => update('equipmentCode', e.target.value)}
            placeholder="e.g. MT-001"
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="eq-name" label="Instrument name" required>
          <input
            id="eq-name"
            type="text"
            value={values.name}
            onChange={(e) => update('name', e.target.value)}
            placeholder="e.g. Digital Caliper 150 mm"
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="eq-category" label="Category" required>
          <select
            id="eq-category"
            value={values.categoryId}
            onChange={(e) => update('categoryId', e.target.value)}
            className={selectClasses}
            required
          >
            <option value="">Select category…</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="eq-manufacturer" label="Manufacturer" required>
          <input
            id="eq-manufacturer"
            type="text"
            value={values.manufacturer}
            onChange={(e) => update('manufacturer', e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="eq-model" label="Model" required>
          <input
            id="eq-model"
            type="text"
            value={values.model}
            onChange={(e) => update('model', e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="eq-serial" label="Serial number" required>
          <input
            id="eq-serial"
            type="text"
            value={values.serialNumber}
            onChange={(e) => update('serialNumber', e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="eq-department" label="Department" required>
          <select
            id="eq-department"
            value={values.departmentId}
            onChange={(e) => update('departmentId', e.target.value)}
            className={selectClasses}
            required
          >
            <option value="">Select department…</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="eq-location" label="Location" required>
          <select
            id="eq-location"
            value={values.locationId}
            onChange={(e) => update('locationId', e.target.value)}
            className={selectClasses}
            required
          >
            <option value="">Select location…</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </FormField>

        <FormField id="eq-range" label="Measurement range (ISO 6.4)">
          <input
            id="eq-range"
            type="text"
            value={values.measurementRange}
            onChange={(e) => update('measurementRange', e.target.value)}
            placeholder="e.g. 0 to 150 mm"
            className={inputClasses}
          />
        </FormField>

        <FormField id="eq-resolution" label="Resolution / Scale division">
          <input
            id="eq-resolution"
            type="text"
            value={values.resolution}
            onChange={(e) => update('resolution', e.target.value)}
            placeholder="e.g. 0.01 mm"
            className={inputClasses}
          />
        </FormField>

        <FormField id="eq-accuracy" label="Accuracy specification">
          <input
            id="eq-accuracy"
            type="text"
            value={values.accuracySpec}
            onChange={(e) => update('accuracySpec', e.target.value)}
            placeholder="e.g. ±0.02 mm"
            className={inputClasses}
          />
        </FormField>

        <FormField id="eq-purchase-date" label="Commissioning / Purchase date">
          <input
            id="eq-purchase-date"
            type="date"
            value={values.purchaseDate}
            onChange={(e) => update('purchaseDate', e.target.value)}
            className={inputClasses}
          />
        </FormField>
      </div>

      <div className="border-border bg-bg/40 flex flex-col gap-4 rounded-lg border p-4">
        <div className="flex flex-wrap items-center gap-6">
          <label className="text-navy flex items-center gap-2 text-sm font-medium">
            <input
              type="checkbox"
              checked={values.calibrationRequired}
              onChange={(e) => update('calibrationRequired', e.target.checked)}
              className="size-4 accent-royal"
            />
            Calibration required
          </label>

          {values.calibrationRequired ? (
            <>
              <FormField id="eq-interval" label="Calibration interval (days)" required>
                <input
                  id="eq-interval"
                  type="number"
                  min={1}
                  max={3650}
                  value={values.calibrationIntervalDays}
                  onChange={(e) => update('calibrationIntervalDays', e.target.value)}
                  className={`${inputClasses} max-w-40`}
                  required
                />
              </FormField>

              <FormField id="eq-workflow-mode" label="Calibration workflow mode">
                <select
                  id="eq-workflow-mode"
                  value={values.calibrationWorkflowMode}
                  onChange={(e) =>
                    update('calibrationWorkflowMode', e.target.value as CalibrationWorkflowMode)
                  }
                  className={selectClasses}
                >
                  {CALIBRATION_WORKFLOW_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m.replace(/_/g, ' ')}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField id="eq-g24-date" label="ILAC G24 review date">
                <input
                  id="eq-g24-date"
                  type="date"
                  value={values.ilacG24ReviewDate}
                  onChange={(e) => update('ilacG24ReviewDate', e.target.value)}
                  className={inputClasses}
                />
              </FormField>
            </>
          ) : null}
        </div>

        {values.calibrationRequired ? (
          <FormField
            id="eq-interval-justification"
            label="ILAC G24 interval justification"
            helper="Document manufacturer recommendation, stability drift, usage severity, and environmental factors."
          >
            <input
              id="eq-interval-justification"
              type="text"
              value={values.intervalJustification}
              onChange={(e) => update('intervalJustification', e.target.value)}
              placeholder="e.g. Manufacturer baseline 365 d; annual drift within ±0.005 mm."
              className={inputClasses}
            />
          </FormField>
        ) : null}
      </div>

      <FormField
        id="eq-criteria"
        label="Acceptance criteria"
        helper="Enter the equipment-specific tolerance or acceptance criteria defined by your quality process."
        required
      >
        <textarea
          id="eq-criteria"
          value={values.acceptanceCriteria}
          onChange={(e) => update('acceptanceCriteria', e.target.value)}
          className={textareaClasses}
          required
        />
      </FormField>

      <FormField id="eq-notes" label="Notes">
        <textarea
          id="eq-notes"
          value={values.notes}
          onChange={(e) => update('notes', e.target.value)}
          className={textareaClasses}
        />
      </FormField>

      <div className="flex justify-end gap-3">
        <button type="button" onClick={() => router.back()} className={buttonClasses('secondary')}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={buttonClasses('primary')}>
          {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create equipment'}
        </button>
      </div>
    </form>
  );
}
