'use client';

import { ShieldCheck, Truck } from 'lucide-react';
import { useState } from 'react';
import {
  formatCalendarDate,
  SUPPLIER_QUALIFICATION_STATUSES,
  type SupplierQualificationStatus,
} from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';

interface AccreditationScopeDto {
  id: string;
  quantityMeasured: string;
  instrumentCategory: string;
  minRange: number | null;
  maxRange: number | null;
  unit: string;
  cmcUncertainty: string;
  verifiedOn: string | null;
}

interface SupplierDto {
  id: string;
  code: string;
  name: string;
  contactEmail: string | null;
  phone: string | null;
  accreditationBody: string | null;
  accreditationNumber: string | null;
  accreditedUntil: string | null;
  qualificationStatus: SupplierQualificationStatus;
  performanceScore: number | null;
  lastEvaluatedOn: string | null;
  nextEvaluationOn: string | null;
  scopes: AccreditationScopeDto[];
}

export function SuppliersClient({
  initialSuppliers,
  canManage,
  canQualify,
}: {
  initialSuppliers: SupplierDto[];
  canManage: boolean;
  canQualify: boolean;
}) {
  const [suppliers, setSuppliers] = useState(initialSuppliers);
  const [selectedId, setSelectedId] = useState(initialSuppliers[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Create provider form
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [body, setBody] = useState('');
  const [accNum, setAccNum] = useState('');
  const [accUntil, setAccUntil] = useState('');

  // Add scope form
  const [qty, setQty] = useState('');
  const [cat, setCat] = useState('');
  const [minRange, setMinRange] = useState('');
  const [maxRange, setMaxRange] = useState('');
  const [unit, setUnit] = useState('mm');
  const [cmc, setCmc] = useState('');

  // Qualify action
  const [qualStatus, setQualStatus] = useState<SupplierQualificationStatus>('QUALIFIED');
  const [perfScore, setPerfScore] = useState('95');
  const [nextEval, setNextEval] = useState('');
  const [qualReauthOpen, setQualReauthOpen] = useState(false);

  const selected = suppliers.find((s) => s.id === selectedId) ?? suppliers[0] ?? null;

  async function reload() {
    const res = await apiRequest<{ data: SupplierDto[] }>('/api/v1/suppliers');
    if (res.ok) setSuppliers(res.data.data);
  }

  async function handleCreateSupplier(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: { id: string } }>('/api/v1/suppliers', {
      method: 'POST',
      body: {
        code: code.trim().toUpperCase(),
        name: name.trim(),
        contactEmail: email.trim() || null,
        accreditationBody: body.trim() || null,
        accreditationNumber: accNum.trim() || null,
        accreditedUntil: accUntil || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Calibration supplier ${code.trim().toUpperCase()} registered as PENDING.`);
    setCode('');
    setName('');
    setEmail('');
    await reload();
    setSelectedId(res.data.data.id);
  }

  async function handleAddScope(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    setBusy(true);
    setError(null);
    const res = await apiRequest(`/api/v1/suppliers/${selected.id}/scopes`, {
      method: 'POST',
      body: {
        quantityMeasured: qty.trim(),
        instrumentCategory: cat.trim(),
        minRange: minRange ? Number(minRange) : null,
        maxRange: maxRange ? Number(maxRange) : null,
        unit: unit.trim(),
        cmcUncertainty: cmc.trim(),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Accreditation scope added to ${selected.name}.`);
    setQty('');
    setCat('');
    setCmc('');
    await reload();
  }

  async function executeQualify() {
    if (!selected) return;
    setBusy(true);
    setError(null);
    const res = await apiRequest(`/api/v1/suppliers/${selected.id}/qualify`, {
      method: 'POST',
      body: {
        qualificationStatus: qualStatus,
        performanceScore: perfScore ? Number(perfScore) : null,
        nextEvaluationOn: nextEval || null,
      },
    });
    setBusy(false);
    setQualReauthOpen(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Updated qualification status of ${selected.name} to ${qualStatus}.`);
    await reload();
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

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="flex flex-col gap-4 lg:col-span-2">
          <div
            role="region"
            aria-label="Calibration providers table"
            tabIndex={0}
            className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
          >
            <table className="w-full text-left text-xs">
              <thead className="border-border bg-bg text-muted border-b uppercase">
                <tr>
                  <th className="px-4 py-3 font-medium">Provider</th>
                  <th className="px-4 py-3 font-medium">Accreditation</th>
                  <th className="px-4 py-3 font-medium">Valid until</th>
                  <th className="px-4 py-3 font-medium">Qualification</th>
                  <th className="px-4 py-3 font-medium">Scopes</th>
                </tr>
              </thead>
              <tbody className="divide-border divide-y">
                {suppliers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="text-muted px-4 py-8 text-center">
                      No external calibration suppliers registered yet.
                    </td>
                  </tr>
                ) : (
                  suppliers.map((s) => (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedId(s.id)}
                      className={`cursor-pointer ${
                        s.id === selected?.id ? 'bg-royal/5' : 'hover:bg-bg/50'
                      }`}
                    >
                      <td className="px-4 py-3">
                        <div className="text-navy font-medium">{s.name}</div>
                        <div className="text-muted font-mono text-[11px]">{s.code}</div>
                      </td>
                      <td className="text-navy px-4 py-3">
                        {s.accreditationBody ?? 'None recorded'}{' '}
                        {s.accreditationNumber ? `(${s.accreditationNumber})` : ''}
                      </td>
                      <td className="text-muted px-4 py-3 tabular-nums">
                        {s.accreditedUntil ? formatCalendarDate(s.accreditedUntil) : '—'}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            s.qualificationStatus === 'QUALIFIED'
                              ? 'bg-status-ok-bg text-status-ok'
                              : s.qualificationStatus === 'SUSPENDED' ||
                                  s.qualificationStatus === 'DISQUALIFIED'
                                ? 'bg-status-overdue-bg text-status-overdue'
                                : 'bg-status-due-bg text-status-due'
                          }`}
                        >
                          {s.qualificationStatus}
                        </span>
                      </td>
                      <td className="text-navy px-4 py-3 tabular-nums">{s.scopes.length}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {selected ? (
            <section className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-navy text-base font-semibold">
                    {selected.name} — Accredited Scope &amp; Qualification
                  </h2>
                  <p className="text-muted text-xs">
                    Performance score: {selected.performanceScore ?? 'Unrated'} · Last evaluated:{' '}
                    {selected.lastEvaluatedOn
                      ? formatCalendarDate(selected.lastEvaluatedOn)
                      : 'Pending'}
                  </p>
                </div>
              </div>

              {selected.scopes.length > 0 ? (
                <table className="w-full text-left text-xs">
                  <thead className="border-border bg-bg text-muted border-b">
                    <tr>
                      <th className="px-3 py-2">Quantity</th>
                      <th className="px-3 py-2">Category</th>
                      <th className="px-3 py-2">Range</th>
                      <th className="px-3 py-2">CMC uncertainty</th>
                    </tr>
                  </thead>
                  <tbody className="divide-border divide-y">
                    {selected.scopes.map((sc) => (
                      <tr key={sc.id}>
                        <td className="text-navy px-3 py-2 font-medium">{sc.quantityMeasured}</td>
                        <td className="text-muted px-3 py-2">{sc.instrumentCategory}</td>
                        <td className="text-navy px-3 py-2 tabular-nums">
                          {sc.minRange ?? '—'} to {sc.maxRange ?? '—'} {sc.unit}
                        </td>
                        <td className="text-navy px-3 py-2 font-mono">{sc.cmcUncertainty}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : (
                <p className="text-muted text-xs">No verified accreditation scopes added yet.</p>
              )}

              {canManage ? (
                <form
                  onSubmit={(e) => void handleAddScope(e)}
                  className="border-border bg-bg/50 grid gap-2 rounded-lg border p-3 sm:grid-cols-3"
                >
                  <input
                    type="text"
                    aria-label="Quantity measured"
                    value={qty}
                    onChange={(e) => setQty(e.target.value)}
                    placeholder="Quantity (e.g. Length)"
                    className={inputClasses}
                    required
                  />
                  <input
                    type="text"
                    aria-label="Instrument category"
                    value={cat}
                    onChange={(e) => setCat(e.target.value)}
                    placeholder="Category (e.g. Calipers)"
                    className={inputClasses}
                    required
                  />
                  <input
                    type="text"
                    aria-label="CMC uncertainty"
                    value={cmc}
                    onChange={(e) => setCmc(e.target.value)}
                    placeholder="CMC (e.g. 0.005 mm)"
                    className={inputClasses}
                    required
                  />
                  <input
                    type="number"
                    step="any"
                    aria-label="Min range"
                    value={minRange}
                    onChange={(e) => setMinRange(e.target.value)}
                    placeholder="Min range"
                    className={inputClasses}
                  />
                  <input
                    type="number"
                    step="any"
                    aria-label="Max range"
                    value={maxRange}
                    onChange={(e) => setMaxRange(e.target.value)}
                    placeholder="Max range"
                    className={inputClasses}
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      aria-label="Unit"
                      value={unit}
                      onChange={(e) => setUnit(e.target.value)}
                      className={`${inputClasses} w-20`}
                      required
                    />
                    <button type="submit" disabled={busy} className={buttonClasses('secondary')}>
                      Add scope
                    </button>
                  </div>
                </form>
              ) : null}

              {canQualify ? (
                <div className="border-border flex flex-wrap items-end gap-3 border-t pt-3">
                  <FormField id="sup-qual" label="Qualification status">
                    <select
                      id="sup-qual"
                      value={qualStatus}
                      onChange={(e) => setQualStatus(e.target.value as SupplierQualificationStatus)}
                      className={selectClasses}
                    >
                      {SUPPLIER_QUALIFICATION_STATUSES.map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </FormField>
                  <FormField id="sup-score" label="Score (0–100)">
                    <input
                      id="sup-score"
                      type="number"
                      min="0"
                      max="100"
                      value={perfScore}
                      onChange={(e) => setPerfScore(e.target.value)}
                      className={`${inputClasses} w-24`}
                    />
                  </FormField>
                  <FormField id="sup-next-eval" label="Next re-evaluation">
                    <input
                      id="sup-next-eval"
                      type="date"
                      value={nextEval}
                      onChange={(e) => setNextEval(e.target.value)}
                      className={inputClasses}
                    />
                  </FormField>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setQualReauthOpen(true)}
                    className={buttonClasses('primary')}
                  >
                    <ShieldCheck size={14} aria-hidden="true" />
                    Update qualification
                  </button>
                </div>
              ) : null}
            </section>
          ) : null}
        </div>

        {canManage ? (
          <aside className="border-border shadow-card h-fit rounded-(--radius-card) border bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <Truck size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-base font-semibold">Register provider</h2>
            </div>
            <form onSubmit={(e) => void handleCreateSupplier(e)} className="flex flex-col gap-3">
              <FormField id="sp-code" label="Supplier code" required>
                <input
                  id="sp-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="CAL-LAB-01"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="sp-name" label="Organization name" required>
                <input
                  id="sp-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="sp-email" label="Contact email">
                <input
                  id="sp-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="sp-body" label="Accreditation body">
                <input
                  id="sp-body"
                  type="text"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  placeholder="A2LA / UKAS / NABL"
                  className={inputClasses}
                />
              </FormField>
              <FormField id="sp-num" label="Accreditation certificate no.">
                <input
                  id="sp-num"
                  type="text"
                  value={accNum}
                  onChange={(e) => setAccNum(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="sp-until" label="Accredited until">
                <input
                  id="sp-until"
                  type="date"
                  value={accUntil}
                  onChange={(e) => setAccUntil(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <button type="submit" disabled={busy} className={buttonClasses('primary')}>
                Register supplier (Pending)
              </button>
            </form>
          </aside>
        ) : null}
      </div>

      <ReauthDialog
        open={qualReauthOpen}
        actionLabel={`update supplier qualification for ${selected?.name ?? 'provider'}`}
        onVerified={executeQualify}
        onCancel={() => setQualReauthOpen(false)}
      />
    </div>
  );
}
