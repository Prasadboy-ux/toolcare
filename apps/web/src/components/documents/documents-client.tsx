'use client';

import { Download, Trash2, Upload } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { apiRequest } from '@/lib/api-client';
import type { CertificateDto } from '@/server/certificates-service';

interface DocumentsClientProps {
  canUpload: boolean;
  canDelete: boolean;
  timeZone: string;
}

function readCsrfCookie(): string | null {
  if (typeof document === 'undefined') return null;
  const match = document.cookie.match(/(?:^|;\s*)toolcare_csrf=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : null;
}

export function DocumentsClient({ canUpload, canDelete, timeZone }: DocumentsClientProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<CertificateDto[]>([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [withdrawing, setWithdrawing] = useState<CertificateDto | null>(null);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<{ data: CertificateDto[] }>('/api/v1/certificates').then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setRows(res.data.data);
    });
    return () => {
      cancelled = true;
    };
  }, [reloadTick]);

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
    const csrf = readCsrfCookie();
    const res = await fetch('/api/v1/certificates', {
      method: 'POST',
      headers: csrf ? { 'X-CSRF-Token': csrf } : undefined,
      body: formData,
    });
    setUploading(false);

    if (!res.ok) {
      const payload = (await res.json().catch(() => null)) as {
        error?: { message?: string };
      } | null;
      setError(payload?.error?.message ?? 'Upload failed.');
      return;
    }
    const payload = (await res.json()) as { meta?: { duplicateSha256Warning?: boolean } };
    if (fileRef.current) fileRef.current.value = '';
    setNotice(
      payload.meta?.duplicateSha256Warning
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
    <div className="flex flex-col gap-5">
      {canUpload ? (
        <form
          onSubmit={(e) => void handleUpload(e)}
          className="border-border shadow-card flex flex-wrap items-end gap-4 rounded-(--radius-card) border bg-white p-4"
        >
          <div className="flex flex-1 flex-col gap-1.5 min-w-56">
            <label htmlFor="cert-file" className="text-navy text-sm font-medium">
              Upload certificate (PDF, JPEG, or PNG)
            </label>
            <input
              ref={fileRef}
              id="cert-file"
              type="file"
              accept=".pdf,.jpg,.jpeg,.png,application/pdf,image/jpeg,image/png"
              className="text-sm"
            />
          </div>
          <button type="submit" disabled={uploading} className={buttonClasses('primary')}>
            <Upload size={16} aria-hidden="true" />
            {uploading ? 'Uploading…' : 'Upload'}
          </button>
        </form>
      ) : null}

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-status-available text-sm font-medium">
          {notice}
        </p>
      ) : null}

      <div
        role="region"
        aria-label="Certificates table"
        tabIndex={0}
        className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Filename</th>
              <th className="px-4 py-3 font-medium">Equipment</th>
              <th className="px-4 py-3 font-medium">Size</th>
              <th className="px-4 py-3 font-medium">Uploaded</th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {loading ? (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-8 text-center">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-8 text-center">
                  No certificates uploaded yet.
                </td>
              </tr>
            ) : (
              rows.map((cert) => (
                <tr key={cert.id}>
                  <td className="text-navy px-4 py-3 font-medium">{cert.originalFilename}</td>
                  <td className="px-4 py-3">
                    {cert.equipmentId && cert.equipmentCode ? (
                      <Link
                        href={`/equipment/${cert.equipmentId}`}
                        className="text-royal-strong font-mono text-xs hover:underline"
                      >
                        {cert.equipmentCode}
                      </Link>
                    ) : (
                      <span className="text-muted">Standalone</span>
                    )}
                  </td>
                  <td className="text-muted px-4 py-3 whitespace-nowrap">
                    {Math.max(1, Math.round(cert.sizeBytes / 1024))} KB
                  </td>
                  <td className="text-muted px-4 py-3 whitespace-nowrap">
                    {formatDate(new Date(cert.uploadedAt), timeZone)}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <a
                        href={`/api/v1/certificates/${cert.id}/download`}
                        className={buttonClasses('secondary')}
                      >
                        <Download size={14} aria-hidden="true" />
                        <span className="hidden sm:inline">Download</span>
                      </a>
                      {canDelete ? (
                        <button
                          type="button"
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
