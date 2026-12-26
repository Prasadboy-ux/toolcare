'use client';

import { Download, FileCheck2, Trash2, Upload } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField, selectClasses } from '@/components/ui/form-field';
import {
  SortableTh,
  TableSkeletonRows,
  compareNullableValues,
  useTableSort,
} from '@/components/ui/sortable-table';
import { apiRequest, type ApiClientError } from '@/lib/api-client';
import type { CertificateDto } from '@/server/certificates-service';

interface DocumentsClientProps {
  canUpload: boolean;
  canDelete: boolean;
  timeZone: string;
}

interface EquipmentOption {
  id: string;
  equipmentCode: string;
  name: string;
}

function formatUploadError(error: ApiClientError): string {
  const issue = error.details?.[0]?.issue;
  switch (issue) {
    case 'EMPTY_FILE':
      return 'The selected file is empty. Choose a valid PDF, JPEG, or PNG certificate.';
    case 'FILE_TOO_LARGE':
      return 'The file exceeds the maximum allowed upload size.';
    case 'DISALLOWED_EXTENSION':
      return 'Only PDF (.pdf), JPEG (.jpg, .jpeg), and PNG (.png) files are accepted.';
    case 'UNSUPPORTED_OR_MISMATCHED_MAGIC_BYTES':
      return 'The file content does not match a valid PDF, JPEG, or PNG certificate.';
    case 'not_found':
      return 'The selected equipment record could not be found.';
    case 'required':
      return 'Select a PDF, JPEG, or PNG file to upload.';
    default:
      return error.message;
  }
}

export function DocumentsClient({ canUpload, canDelete, timeZone }: DocumentsClientProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<CertificateDto[] | null>(null);
  const [equipmentOptions, setEquipmentOptions] = useState<EquipmentOption[]>([]);
  const [equipmentId, setEquipmentId] = useState('');
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [withdrawing, setWithdrawing] = useState<CertificateDto | null>(null);
  const { sort, toggleSort, announcement } = useTableSort<
    'originalFilename' | 'equipmentCode' | 'sizeBytes' | 'uploadedAt'
  >('uploadedAt', 'desc');

  const sortedRows = useMemo(() => {
    if (!rows) return null;
    if (!sort.key) return rows;
    return [...rows].sort((a, b) => compareNullableValues(a[sort.key!], b[sort.key!], sort.dir));
  }, [rows, sort]);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<{ data: CertificateDto[] }>('/api/v1/certificates').then((res) => {
      if (cancelled) return;
      if (!res.ok) {
        setError(res.error.message);
        setRows([]);
        return;
      }
      setRows(res.data.data);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

  useEffect(() => {
    if (!canUpload) return;
    let cancelled = false;
    void apiRequest<{ data: EquipmentOption[] }>('/api/v1/equipment?pageSize=100').then((res) => {
      if (!cancelled && res.ok) setEquipmentOptions(res.data.data);
    });
    return () => {
      cancelled = true;
    };
  }, [canUpload]);

  async function handleUpload(event: React.FormEvent) {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) {
      setError('Select a PDF, JPEG, or PNG file to upload.');
      return;
    }
    setUploading(true);
    setError(null);
    setNotice(null);

    const formData = new FormData();
    formData.set('file', file);
    if (equipmentId) formData.set('equipmentId', equipmentId);

    const res = await apiRequest<{
      data: CertificateDto;
      meta?: { duplicateSha256Warning?: boolean };
    }>('/api/v1/certificates', {
      method: 'POST',
      body: formData,
    });
    setUploading(false);

    if (!res.ok) {
      setError(formatUploadError(res.error));
      return;
    }
    if (fileRef.current) fileRef.current.value = '';
    setEquipmentId('');
    setNotice(
      res.data.meta?.duplicateSha256Warning
        ? 'Certificate uploaded. Note: a file with the same SHA-256 digest already exists.'
        : 'Certificate uploaded securely. Uploading a certificate does not change equipment status.',
    );
    setReloadTick((t) => t + 1);
  }

  async function handleWithdraw() {
    if (!withdrawing) return;
    const res = await apiRequest(`/api/v1/certificates/${withdrawing.id}`, { method: 'DELETE' });
    setWithdrawing(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice('Certificate withdrawn. The archived file remains retained per policy.');
    setReloadTick((t) => t + 1);
  }

  return (
    <div className="flex flex-col gap-6">
      {canUpload ? (
        <form
          onSubmit={(e) => void handleUpload(e)}
          noValidate
          className="border-border grid gap-4 rounded-(--radius-card) border bg-white p-4 md:grid-cols-[1fr_minmax(14rem,20rem)_auto] md:items-end"
        >
          <FormField id="cert-file" label="Certificate file (PDF, JPEG, or PNG)" required>
            <input
              ref={fileRef}
              id="cert-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              className="border-input file:bg-bg file:text-navy min-h-11 w-full rounded-lg border bg-white px-3 py-2 text-sm file:me-3 file:rounded-md file:border-0 file:px-3 file:py-1 file:text-xs file:font-semibold md:min-h-10"
            />
          </FormField>
          <FormField id="cert-equipment" label="Equipment (optional)">
            <select
              id="cert-equipment"
              value={equipmentId}
              onChange={(e) => setEquipmentId(e.target.value)}
              className={selectClasses}
            >
              <option value="">Standalone (unlinked)</option>
              {equipmentOptions.map((eq) => (
                <option key={eq.id} value={eq.id}>
                  {eq.equipmentCode} — {eq.name}
                </option>
              ))}
            </select>
          </FormField>
          <button type="submit" disabled={uploading} className={buttonClasses('primary')}>
            <Upload size={16} aria-hidden="true" />
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </form>
      ) : null}

      {error ? (
        <p
          role="alert"
          className="bg-status-overdue-bg text-status-overdue rounded-lg px-4 py-3 text-sm font-medium"
        >
          {error}
        </p>
      ) : null}
      {notice ? (
        <p
          role="status"
          className="bg-status-available-bg text-status-available rounded-lg px-4 py-3 text-sm font-medium"
        >
          {notice}
        </p>
      ) : null}

      <div
        role="region"
        aria-label="Certificates table"
        tabIndex={0}
        className="border-border max-h-[70vh] overflow-auto rounded-(--radius-card) border bg-white"
      >
        <span className="sr-only" aria-live="polite">
          {announcement}
        </span>
        <table className="w-full border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr>
              <SortableTh
                sortKey="originalFilename"
                label="Filename"
                activeKey={sort.key}
                direction={sort.dir}
                onSort={toggleSort}
              />
              <SortableTh
                sortKey="equipmentCode"
                label="Equipment"
                activeKey={sort.key}
                direction={sort.dir}
                onSort={toggleSort}
              />
              <SortableTh
                sortKey="sizeBytes"
                label="Size (KB)"
                align="right"
                activeKey={sort.key}
                direction={sort.dir}
                onSort={toggleSort}
              />
              <SortableTh
                sortKey="uploadedAt"
                label="Uploaded"
                activeKey={sort.key}
                direction={sort.dir}
                onSort={toggleSort}
              />
              <th
                scope="col"
                className="border-border bg-bg text-muted sticky top-0 z-10 border-b px-4 py-3 text-right text-xs font-semibold whitespace-nowrap"
              >
                Actions
              </th>
            </tr>
          </thead>
          <tbody>
            {sortedRows === null ? (
              <TableSkeletonRows columns={5} rows={4} />
            ) : sortedRows.length === 0 ? (
              <tr>
                <td colSpan={5} className="px-6 py-12 text-center">
                  <div className="flex flex-col items-center gap-2">
                    <FileCheck2 size={24} className="text-muted" aria-hidden="true" />
                    <p className="text-navy text-sm font-medium">No certificates uploaded yet</p>
                    <p className="text-muted text-sm">
                      Upload a PDF, JPEG, or PNG certificate above to archive it privately.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              sortedRows.map((cert) => (
                <tr key={cert.id} className="hover:bg-bg/50 transition-colors duration-150">
                  <td className="border-border text-navy border-b px-4 py-3 font-medium">
                    {cert.originalFilename}
                  </td>
                  <td className="border-border border-b px-4 py-3">
                    {cert.equipmentId && cert.equipmentCode ? (
                      <Link
                        href={`/equipment/${cert.equipmentId}`}
                        className="text-royal-strong font-mono text-xs font-semibold hover:underline"
                      >
                        {cert.equipmentCode}
                      </Link>
                    ) : (
                      <span className="text-muted">Standalone</span>
                    )}
                  </td>
                  <td className="border-border text-muted border-b px-4 py-3 text-right whitespace-nowrap tabular-nums">
                    {Math.max(1, Math.round(cert.sizeBytes / 1024))}
                  </td>
                  <td className="border-border text-muted border-b px-4 py-3 whitespace-nowrap tabular-nums">
                    {formatDate(new Date(cert.uploadedAt), timeZone)}
                  </td>
                  <td className="border-border border-b px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <a
                        href={`/api/v1/certificates/${cert.id}/download`}
                        aria-label={`Download ${cert.originalFilename}`}
                        className={buttonClasses('secondary')}
                      >
                        <Download size={14} aria-hidden="true" />
                        <span className="hidden sm:inline">Download</span>
                      </a>
                      {canDelete ? (
                        <button
                          type="button"
                          aria-label={`Withdraw ${cert.originalFilename}`}
                          onClick={() => setWithdrawing(cert)}
                          className={buttonClasses('destructive')}
                        >
                          <Trash2 size={14} aria-hidden="true" />
                          <span className="hidden sm:inline">Withdraw</span>
                        </button>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={withdrawing !== null}
        title="Withdraw certificate?"
        description={`Logically withdraw "${withdrawing?.originalFilename ?? ''}". Linked calibration records will show "Certificate withdrawn" while the file remains retained per policy.`}
        confirmLabel="Withdraw"
        onCancel={() => setWithdrawing(null)}
        onConfirm={() => void handleWithdraw()}
      />
    </div>
  );
}
