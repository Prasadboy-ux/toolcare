'use client';

import { AlertTriangle, ArrowRight, GitBranch, Link2, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import { formatCalendarDate, type TraceabilityVerificationStatus } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface TraceabilityWarning {
  code?: string;
  severity?: 'ERROR' | 'WARNING';
  message?: string;
}

interface TraceabilityLinkRow {
  id: string;
  equipmentId: string;
  equipmentCode: string;
  equipmentName: string;
  calibrationRecordId: string;
  calibrationDate: string | null;
  certificateNumber: string | null;
  providerName: string | null;
  certificateFilename: string | null;
  referenceStandardId: string | null;
  referenceStandardCode: string | null;
  referenceStandardName: string | null;
  nmiTraceabilityRef: string | null;
  parentLinkId: string | null;
  siEvidenceRef: string | null;
  verificationStatus: TraceabilityVerificationStatus;
  verificationWarnings: unknown[];
  verifiedByName: string | null;
}

interface ReferenceStandardRow {
  id: string;
  standardCode: string;
  name: string;
  manufacturer: string;
  serialNumber: string;
  parameter: string;
  measurementRange: string;
  calibrationCertNumber: string | null;
  calibratedByProviderName: string | null;
  calibratedOn: string | null;
  expiresOn: string | null;
  nmiTraceabilityRef: string | null;
  uncertaintyStatement: string | null;
  status: string;
}

interface CalibrationOption {
  id: string;
  equipmentId: string;
  equipmentCode: string;
  performedOn: string;
  certificateId: string | null;
  certificateNumber: string | null;
}

interface ProviderOption {
  id: string;
  name: string;
}

const STATUS_BADGE: Record<TraceabilityVerificationStatus, string> = {
  VERIFIED: 'bg-status-ok-bg text-status-ok',
  PENDING: 'bg-bg text-muted',
  WARNING: 'bg-status-due-bg text-status-due',
  INVALID: 'bg-status-overdue-bg text-status-overdue',
  MISSING: 'bg-status-overdue-bg text-status-overdue',
};

export function TraceabilityClient({
  initialLinks,
  initialStandards,
  calibrations,
  providers,
  canManage,
  canVerify,
}: {
  initialLinks: TraceabilityLinkRow[];
  initialStandards: ReferenceStandardRow[];
  calibrations: CalibrationOption[];
  providers: ProviderOption[];
  canManage: boolean;
  canVerify: boolean;
}) {
  const [links, setLinks] = useState(initialLinks);
  const [standards, setStandards] = useState(initialStandards);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create traceability link form
  const [calId, setCalId] = useState(calibrations[0]?.id ?? '');
  const [providerId, setProviderId] = useState('');
  const [stdId, setStdId] = useState(standards[0]?.id ?? '');
  const [parentLinkId, setParentLinkId] = useState('');
  const [siRef, setSiRef] = useState('');

  // Create reference standard form
  const [stdCode, setStdCode] = useState('');
  const [stdName, setStdName] = useState('');
  const [stdMfg, setStdMfg] = useState('');
  const [stdSerial, setStdSerial] = useState('');
  const [stdParam, setStdParam] = useState('');
  const [stdRange, setStdRange] = useState('');
  const [stdCert, setStdCert] = useState('');
  const [stdExpires, setStdExpires] = useState('');
  const [stdNmi, setStdNmi] = useState('');

  const linkMap = useMemo(() => new Map(links.map((l) => [l.id, l])), [links]);

  async function refreshAll() {
    const [lRes, sRes] = await Promise.all([
      apiRequest<{ data: TraceabilityLinkRow[] }>('/api/v1/traceability/links'),
      apiRequest<{ data: ReferenceStandardRow[] }>('/api/v1/traceability/reference-standards'),
    ]);
    if (lRes.ok) setLinks(lRes.data.data);
    if (sRes.ok) setStandards(sRes.data.data);
  }

  async function handleCreateLink(e: React.FormEvent) {
    e.preventDefault();
    const cal = calibrations.find((c) => c.id === calId);
    if (!cal) {
      setError('Select a recorded calibration event first.');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest<{
      data: { verificationStatus: TraceabilityVerificationStatus; warnings: unknown[] };
    }>('/api/v1/traceability/links', {
      method: 'POST',
      body: {
        equipmentId: cal.equipmentId,
        calibrationRecordId: cal.id,
        providerId: providerId || null,
        certificateId: cal.certificateId ?? null,
        referenceStandardId: stdId || null,
        parentLinkId: parentLinkId || null,
        siEvidenceRef: siRef.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(
      `Traceability chain created (${res.data.data.verificationStatus}, ${res.data.data.warnings.length} diagnostic notice(s)).`,
    );
    setSiRef('');
    await refreshAll();
  }

  async function handleVerify(linkId: string) {
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: { verificationStatus: TraceabilityVerificationStatus } }>(
      `/api/v1/traceability/links/${linkId}/verify`,
      { method: 'POST' },
    );
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Chain evaluation completed: ${res.data.data.verificationStatus}.`);
    await refreshAll();
  }

  async function handleCreateStandard(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest('/api/v1/traceability/reference-standards', {
      method: 'POST',
      body: {
        standardCode: stdCode.trim().toUpperCase(),
        name: stdName.trim(),
        manufacturer: stdMfg.trim(),
        serialNumber: stdSerial.trim(),
        parameter: stdParam.trim(),
        measurementRange: stdRange.trim(),
        calibrationCertNumber: stdCert.trim() || null,
        expiresOn: stdExpires || null,
        nmiTraceabilityRef: stdNmi.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Reference standard ${stdCode.trim().toUpperCase()} added.`);
    setStdCode('');
    setStdName('');
    setStdMfg('');
    setStdSerial('');
    setStdParam('');
    setStdRange('');
    setStdCert('');
    setStdNmi('');
    await refreshAll();
  }

  function renderChainLineage(link: TraceabilityLinkRow) {
    const chain: TraceabilityLinkRow[] = [link];
    let curr: TraceabilityLinkRow | undefined = link;
    const seen = new Set<string>([link.id]);
    while (curr?.parentLinkId && !seen.has(curr.parentLinkId)) {
      const parent = linkMap.get(curr.parentLinkId);
      if (!parent) break;
      seen.add(parent.id);
      chain.push(parent);
      curr = parent;
    }
    return chain;
  }

  return (
    <div className="flex flex-col gap-6">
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

      <section className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <GitBranch size={18} className="text-royal-strong" aria-hidden="true" />
          <h2 className="text-navy text-base font-semibold">
            Visual metrological traceability tree
          </h2>
        </div>

        {links.length === 0 ? (
          <div className="border-border shadow-card rounded-(--radius-card) border bg-white p-8 text-center text-sm text-muted">
            No traceability links documented yet. Register reference standards below and link an
            equipment calibration event.
          </div>
        ) : (
          <div className="grid gap-4">
            {links.map((link) => {
              const chain = renderChainLineage(link);
              const warnings = (link.verificationWarnings ?? []) as TraceabilityWarning[];
              return (
                <article
                  key={link.id}
                  className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_BADGE[link.verificationStatus]}`}
                      >
                        {link.verificationStatus}
                      </span>
                      <Link
                        href={`/equipment/${link.equipmentId}`}
                        className="text-royal-strong font-mono text-sm font-semibold hover:underline"
                      >
                        {link.equipmentCode}
                      </Link>
                      <span className="text-navy text-sm font-medium">{link.equipmentName}</span>
                    </div>
                    {canVerify ? (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleVerify(link.id)}
                        className={buttonClasses('secondary')}
                      >
                        <ShieldCheck size={14} aria-hidden="true" />
                        Verify traceability chain
                      </button>
                    ) : null}
                  </div>

                  {/* Interactive visual node path */}
                  <div className="bg-bg/70 flex flex-wrap items-center gap-2 rounded-lg p-3 text-xs">
                    {chain.map((node, i) => (
                      <div key={node.id} className="flex flex-wrap items-center gap-2">
                        {i > 0 ? (
                          <ArrowRight
                            size={14}
                            className="text-muted shrink-0"
                            aria-hidden="true"
                          />
                        ) : null}
                        <div className="border-border rounded-md border bg-white px-3 py-2">
                          <div className="text-navy font-mono font-semibold">
                            {node.equipmentCode}
                          </div>
                          <div className="text-muted text-[11px]">
                            Cal:{' '}
                            {node.calibrationDate ? formatCalendarDate(node.calibrationDate) : '—'}
                          </div>
                        </div>
                        <ArrowRight size={14} className="text-muted shrink-0" aria-hidden="true" />
                        <div className="border-border rounded-md border bg-white px-3 py-2">
                          <div className="text-navy font-medium">
                            {node.providerName ?? 'Internal lab'}
                          </div>
                          <div className="text-muted text-[11px]">
                            Cert: {node.certificateFilename ?? node.certificateNumber ?? 'MISSING'}
                          </div>
                        </div>
                        <ArrowRight size={14} className="text-muted shrink-0" aria-hidden="true" />
                        <div className="border-border rounded-md border bg-white px-3 py-2">
                          <div className="text-navy font-mono font-semibold">
                            {node.referenceStandardCode ?? 'No Reference Std'}
                          </div>
                          <div className="text-muted text-[11px]">
                            SI / NMI: {node.siEvidenceRef ?? node.nmiTraceabilityRef ?? 'MISSING'}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>

                  {warnings.length > 0 ? (
                    <ul className="space-y-1">
                      {warnings.map((w, idx) => (
                        <li
                          key={idx}
                          className={`flex items-start gap-2 rounded-md px-3 py-2 text-xs font-medium ${
                            w.severity === 'ERROR'
                              ? 'bg-status-overdue-bg text-status-overdue'
                              : 'bg-status-due-bg text-status-due'
                          }`}
                        >
                          <AlertTriangle size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                          <span>{w.message ?? JSON.stringify(w)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="text-status-ok text-xs font-medium">
                      Unbroken documented path verified across provider scope, certificate, and
                      reference standard.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {canManage ? (
          <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5">
            <div className="flex items-center gap-2">
              <Link2 size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-base font-semibold">
                Link equipment calibration to reference chain
              </h2>
            </div>
            <form onSubmit={(e) => void handleCreateLink(e)} className="flex flex-col gap-3">
              <FormField id="tr-cal" label="Calibration event" required>
                <select
                  id="tr-cal"
                  value={calId}
                  onChange={(e) => setCalId(e.target.value)}
                  className={selectClasses}
                >
                  {calibrations.length === 0 ? (
                    <option value="">No calibrations recorded yet</option>
                  ) : (
                    calibrations.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.equipmentCode} · {c.performedOn}{' '}
                        {c.certificateNumber ? `(${c.certificateNumber})` : ''}
                      </option>
                    ))
                  )}
                </select>
              </FormField>
              <FormField id="tr-prov" label="Calibration provider">
                <select
                  id="tr-prov"
                  value={providerId}
                  onChange={(e) => setProviderId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">Internal laboratory</option>
                  {providers.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="tr-std" label="Reference standard">
                <select
                  id="tr-std"
                  value={stdId}
                  onChange={(e) => setStdId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">None linked</option>
                  {standards.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.standardCode} — {s.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="tr-parent" label="Parent hierarchy link (multi-tier)">
                <select
                  id="tr-parent"
                  value={parentLinkId}
                  onChange={(e) => setParentLinkId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">Top-level / direct NMI standard</option>
                  {links.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.equipmentCode} ({l.referenceStandardCode ?? 'Direct'})
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="tr-si" label="SI / NMI traceability evidence reference">
                <input
                  id="tr-si"
                  type="text"
                  value={siRef}
                  onChange={(e) => setSiRef(e.target.value)}
                  placeholder="e.g. NIST SRM 8201 / PTB-2025-1182"
                  className={inputClasses}
                />
              </FormField>
              <button type="submit" disabled={busy || !calId} className={buttonClasses('primary')}>
                Create &amp; evaluate chain
              </button>
            </form>
          </section>
        ) : null}

        {canManage ? (
          <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-5">
            <h2 className="text-navy text-base font-semibold">Register reference standard</h2>
            <form
              onSubmit={(e) => void handleCreateStandard(e)}
              className="grid gap-3 sm:grid-cols-2"
            >
              <FormField id="rs-code" label="Standard code" required>
                <input
                  id="rs-code"
                  type="text"
                  value={stdCode}
                  onChange={(e) => setStdCode(e.target.value)}
                  placeholder="REF-GB-01"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="rs-name" label="Standard name" required>
                <input
                  id="rs-name"
                  type="text"
                  value={stdName}
                  onChange={(e) => setStdName(e.target.value)}
                  placeholder="Grade 0 Ceramic Gauge Block Set"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="rs-mfg" label="Manufacturer" required>
                <input
                  id="rs-mfg"
                  type="text"
                  value={stdMfg}
                  onChange={(e) => setStdMfg(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="rs-sn" label="Serial number" required>
                <input
                  id="rs-sn"
                  type="text"
                  value={stdSerial}
                  onChange={(e) => setStdSerial(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="rs-param" label="Parameter" required>
                <input
                  id="rs-param"
                  type="text"
                  value={stdParam}
                  onChange={(e) => setStdParam(e.target.value)}
                  placeholder="Length / Dimensional"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="rs-range" label="Range" required>
                <input
                  id="rs-range"
                  type="text"
                  value={stdRange}
                  onChange={(e) => setStdRange(e.target.value)}
                  placeholder="0.5 – 100 mm"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="rs-cert" label="Certificate no.">
                <input
                  id="rs-cert"
                  type="text"
                  value={stdCert}
                  onChange={(e) => setStdCert(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="rs-exp" label="Valid until">
                <input
                  id="rs-exp"
                  type="date"
                  value={stdExpires}
                  onChange={(e) => setStdExpires(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <div className="sm:col-span-2">
                <FormField id="rs-nmi" label="NMI / SI reference">
                  <input
                    id="rs-nmi"
                    type="text"
                    value={stdNmi}
                    onChange={(e) => setStdNmi(e.target.value)}
                    placeholder="NIST / PTB / NIM SI realization ref"
                    className={inputClasses}
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={busy} className={buttonClasses('secondary')}>
                  Add reference standard
                </button>
              </div>
            </form>
          </section>
        ) : null}
      </div>

      <section
        aria-label="Reference standards inventory"
        tabIndex={0}
        className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
      >
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-navy text-sm font-semibold">Reference standards inventory</h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-border bg-bg text-muted border-b uppercase">
            <tr>
              <th className="px-4 py-2.5 font-medium">Code</th>
              <th className="px-4 py-2.5 font-medium">Standard</th>
              <th className="px-4 py-2.5 font-medium">Parameter / Range</th>
              <th className="px-4 py-2.5 font-medium">NMI / SI ref</th>
              <th className="px-4 py-2.5 font-medium">Expires</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {standards.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-muted px-4 py-6 text-center">
                  No reference standards registered yet.
                </td>
              </tr>
            ) : (
              standards.map((s) => (
                <tr key={s.id}>
                  <td className="text-navy px-4 py-2.5 font-mono font-semibold">
                    {s.standardCode}
                  </td>
                  <td className="text-navy px-4 py-2.5">
                    {s.name} ({s.serialNumber})
                  </td>
                  <td className="text-muted px-4 py-2.5">
                    {s.parameter} · {s.measurementRange}
                  </td>
                  <td className="text-navy px-4 py-2.5 font-mono">{s.nmiTraceabilityRef ?? '—'}</td>
                  <td className="text-muted px-4 py-2.5 tabular-nums">
                    {s.expiresOn ? formatCalendarDate(s.expiresOn) : '—'}
                  </td>
                  <td className="text-navy px-4 py-2.5 font-medium">{s.status}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
