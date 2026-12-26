'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import {
  FormField,
  inputClasses,
  selectClasses,
  textareaClasses,
} from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface MaintenanceFormClientProps {
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  defaultDate: string;
  certificates?: { id: string; originalFilename: string }[];
}

export function MaintenanceFormClient({
  equipmentId,
  equipmentCode,
  equipmentName,
  defaultDate,
  certificates = [],
}: MaintenanceFormClientProps) {
  const router = useRouter();
  const [maintenanceType, setMaintenanceType] = useState<'PREVENTIVE' | 'CORRECTIVE'>('CORRECTIVE');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [performedByName, setPerformedByName] = useState('');
  const [startedOn, setStartedOn] = useState(defaultDate);
  const [findings, setFindings] = useState('');
  const [certificateId, setCertificateId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (title.trim().length < 2 || !description.trim() || !performedByName.trim() || !startedOn) {
      setError('Complete all required fields.');
      return;
    }
    setSaving(true);
    const res = await apiRequest<{ data: { id: string } }>(
      `/api/v1/equipment/${equipmentId}/maintenance`,
      {
        method: 'POST',
        body: {
          maintenanceType,
          title: title.trim(),
          description: description.trim(),
          performedByName: performedByName.trim(),
          startedOn,
          findings: findings.trim() || null,
          certificateId: certificateId || null,
        },
      },
    );
    setSaving(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.push(`/maintenance/${res.data.data.id}`);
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
        <FormField id="mnt-type" label="Maintenance type" required>
          <select
            id="mnt-type"
            value={maintenanceType}
            onChange={(e) => setMaintenanceType(e.target.value as 'PREVENTIVE' | 'CORRECTIVE')}
            className={selectClasses}
          >
            <option value="CORRECTIVE">Corrective (sets Under maintenance)</option>
            <option value="PREVENTIVE">Preventive (status unchanged)</option>
          </select>
        </FormField>

        <FormField id="mnt-started" label="Started on" required>
          <input
            id="mnt-started"
            type="date"
            value={startedOn}
            onChange={(e) => setStartedOn(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="mnt-title" label="Title" required>
          <input
            id="mnt-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="mnt-by" label="Technician / Vendor" required>
          <input
            id="mnt-by"
            type="text"
            value={performedByName}
            onChange={(e) => setPerformedByName(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>
      </div>

      <FormField id="mnt-desc" label="Description" required>
        <textarea
          id="mnt-desc"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className={textareaClasses}
          required
        />
      </FormField>

      <FormField id="mnt-findings" label="Findings (optional)">
        <textarea
          id="mnt-findings"
          value={findings}
          onChange={(e) => setFindings(e.target.value)}
          className={textareaClasses}
        />
      </FormField>

      <FormField id="mnt-cert" label="Attach certificate / report (optional)">
        <select
          id="mnt-cert"
          value={certificateId}
          onChange={(e) => setCertificateId(e.target.value)}
          className={selectClasses}
        >
          <option value="">None attached</option>
          {certificates.map((c) => (
            <option key={c.id} value={c.id}>
              {c.originalFilename}
            </option>
          ))}
        </select>
      </FormField>

      <div className="flex justify-end gap-3">
        <button type="button" onClick={() => router.back()} className={buttonClasses('secondary')}>
          Cancel
        </button>
        <button type="submit" disabled={saving} className={buttonClasses('primary')}>
          {saving ? 'Saving…' : 'Create maintenance record'}
        </button>
      </div>
    </form>
  );
}
