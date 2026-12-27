'use client';

import { AlertTriangle, CheckCircle2, Plus, Thermometer } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface ZoneDto {
  id: string;
  code: string;
  name: string;
  departmentName: string | null;
  monitoringEquipmentCode: string | null;
  tempMinC: number;
  tempMaxC: number;
  humidityMinPct: number;
  humidityMaxPct: number;
  isActive: boolean;
}

interface EnvLogDto {
  id: string;
  zoneId: string;
  zoneCode: string;
  zoneName: string;
  recordedAt: string;
  recordedByName: string;
  temperatureC: number;
  humidityPct: number;
  isExcursion: boolean;
  excursionNotes: string | null;
  correctiveActionTaken: string | null;
}

interface Option {
  id: string;
  name: string;
}

interface EquipmentOption {
  id: string;
  equipmentCode: string;
  name: string;
}

export function EnvironmentClient({
  initialData,
  departments,
  equipments,
  canRecord,
  canManage,
  timeZone,
}: {
  initialData: { zones: ZoneDto[]; logs: EnvLogDto[] };
  departments: Option[];
  equipments: EquipmentOption[];
  canRecord: boolean;
  canManage: boolean;
  timeZone: string;
}) {
  const [data, setData] = useState(initialData);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Reading form
  const [zoneId, setZoneId] = useState(initialData.zones[0]?.id ?? '');
  const [tempC, setTempC] = useState('21.5');
  const [humidityPct, setHumidityPct] = useState('45.0');
  const [excNotes, setExcNotes] = useState('');
  const [corrAction, setCorrAction] = useState('');

  // Zone form
  const [zCode, setZCode] = useState('');
  const [zName, setZName] = useState('');
  const [zDeptId, setZDeptId] = useState('');
  const [zEqId, setZEqId] = useState('');
  const [zTMin, setZTMin] = useState('18');
  const [zTMax, setZTMax] = useState('24');
  const [zHMin, setZHMin] = useState('30');
  const [zHMax, setZHMax] = useState('60');

  async function reload() {
    const res = await apiRequest<{ data: { zones: ZoneDto[]; logs: EnvLogDto[] } }>(
      '/api/v1/environment',
    );
    if (res.ok) {
      setData(res.data.data);
      if (!zoneId && res.data.data.zones[0]) setZoneId(res.data.data.zones[0].id);
    }
  }

  async function handleLogReading(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    const res = await apiRequest<{ data: { isExcursion: boolean } }>('/api/v1/environment', {
      method: 'POST',
      body: {
        zoneId,
        temperatureC: Number(tempC),
        humidityPct: Number(humidityPct),
        excursionNotes: excNotes.trim() || null,
        correctiveActionTaken: corrAction.trim() || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(
      res.data.data.isExcursion
        ? 'Excursion detected: temperature or humidity fell outside configured zone limits! QA notifications queued.'
        : 'Environmental reading recorded within specification.',
    );
    setExcNotes('');
    setCorrAction('');
    await reload();
  }

  async function handleCreateZone(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ data: { id: string } }>('/api/v1/environment/zones', {
      method: 'POST',
      body: {
        code: zCode.trim().toUpperCase(),
        name: zName.trim(),
        departmentId: zDeptId || null,
        monitoringEquipmentId: zEqId || null,
        tempMinC: Number(zTMin),
        tempMaxC: Number(zTMax),
        humidityMinPct: Number(zHMin),
        humidityMaxPct: Number(zHMax),
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setNotice(`Monitoring zone ${zCode.trim().toUpperCase()} configured.`);
    setZCode('');
    setZName('');
    setZoneId(res.data.data.id);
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

      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.zones.length === 0 ? (
          <div className="border-border col-span-full rounded-(--radius-card) border bg-white p-6 text-center text-sm text-muted">
            No laboratory environmental zones configured yet.
          </div>
        ) : (
          data.zones.map((z) => (
            <article
              key={z.id}
              className="border-border shadow-card flex flex-col gap-2 rounded-(--radius-card) border bg-white p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-royal-strong font-mono text-xs font-semibold">{z.code}</span>
                <span className="text-muted text-xs">
                  {z.monitoringEquipmentCode ?? 'Manual log'}
                </span>
              </div>
              <h2 className="text-navy text-sm font-semibold">{z.name}</h2>
              <dl className="grid grid-cols-2 gap-2 text-xs">
                <div className="bg-bg rounded p-2">
                  <dt className="text-muted">Temperature limit</dt>
                  <dd className="text-navy font-semibold tabular-nums">
                    {z.tempMinC}°C – {z.tempMaxC}°C
                  </dd>
                </div>
                <div className="bg-bg rounded p-2">
                  <dt className="text-muted">Humidity limit</dt>
                  <dd className="text-navy font-semibold tabular-nums">
                    {z.humidityMinPct}% – {z.humidityMaxPct}% RH
                  </dd>
                </div>
              </dl>
              {z.departmentName ? (
                <p className="text-muted text-[11px]">Department: {z.departmentName}</p>
              ) : null}
            </article>
          ))
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {canRecord ? (
          <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <Thermometer size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-sm font-semibold">Log ambient reading</h2>
            </div>
            <form onSubmit={(e) => void handleLogReading(e)} className="grid gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <FormField id="env-zone" label="Monitoring zone" required>
                  <select
                    id="env-zone"
                    value={zoneId}
                    onChange={(e) => setZoneId(e.target.value)}
                    className={selectClasses}
                    required
                  >
                    {data.zones.length === 0 ? (
                      <option value="">Create a zone first…</option>
                    ) : (
                      data.zones.map((z) => (
                        <option key={z.id} value={z.id}>
                          {z.code} — {z.name} ({z.tempMinC}–{z.tempMaxC}°C / {z.humidityMinPct}–
                          {z.humidityMaxPct}%)
                        </option>
                      ))
                    )}
                  </select>
                </FormField>
              </div>
              <FormField id="env-temp" label="Temperature (°C)" required>
                <input
                  id="env-temp"
                  type="number"
                  step="0.1"
                  value={tempC}
                  onChange={(e) => setTempC(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="env-rh" label="Relative humidity (%)" required>
                <input
                  id="env-rh"
                  type="number"
                  step="0.1"
                  value={humidityPct}
                  onChange={(e) => setHumidityPct(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="env-exc" label="Deviation notes (if applicable)">
                <input
                  id="env-exc"
                  type="text"
                  value={excNotes}
                  onChange={(e) => setExcNotes(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <FormField id="env-corr" label="Immediate corrective action">
                <input
                  id="env-corr"
                  type="text"
                  value={corrAction}
                  onChange={(e) => setCorrAction(e.target.value)}
                  className={inputClasses}
                />
              </FormField>
              <div className="sm:col-span-2">
                <button
                  type="submit"
                  disabled={busy || !zoneId}
                  className={buttonClasses('primary')}
                >
                  Record reading
                </button>
              </div>
            </form>
          </section>
        ) : null}

        {canManage ? (
          <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-5">
            <div className="mb-3 flex items-center gap-2">
              <Plus size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-sm font-semibold">Configure environmental zone</h2>
            </div>
            <form onSubmit={(e) => void handleCreateZone(e)} className="grid gap-3 sm:grid-cols-2">
              <FormField id="zn-code" label="Zone code" required>
                <input
                  id="zn-code"
                  type="text"
                  value={zCode}
                  onChange={(e) => setZCode(e.target.value)}
                  placeholder="LAB-DIM-01"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="zn-name" label="Zone name" required>
                <input
                  id="zn-name"
                  type="text"
                  value={zName}
                  onChange={(e) => setZName(e.target.value)}
                  placeholder="Dimensional Metrology Room"
                  className={inputClasses}
                  required
                />
              </FormField>
              <FormField id="zn-dept" label="Department">
                <select
                  id="zn-dept"
                  value={zDeptId}
                  onChange={(e) => setZDeptId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">All / Shared lab</option>
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <FormField id="zn-eq" label="Monitoring logger equipment">
                <select
                  id="zn-eq"
                  value={zEqId}
                  onChange={(e) => setZEqId(e.target.value)}
                  className={selectClasses}
                >
                  <option value="">Unspecified</option>
                  {equipments.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.equipmentCode} — {e.name}
                    </option>
                  ))}
                </select>
              </FormField>
              <div className="grid grid-cols-2 gap-2">
                <FormField id="zn-tmin" label="Temp min (°C)" required>
                  <input
                    id="zn-tmin"
                    type="number"
                    step="0.5"
                    value={zTMin}
                    onChange={(e) => setZTMin(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="zn-tmax" label="Temp max (°C)" required>
                  <input
                    id="zn-tmax"
                    type="number"
                    step="0.5"
                    value={zTMax}
                    onChange={(e) => setZTMax(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <FormField id="zn-hmin" label="RH min (%)" required>
                  <input
                    id="zn-hmin"
                    type="number"
                    step="1"
                    value={zHMin}
                    onChange={(e) => setZHMin(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
                <FormField id="zn-hmax" label="RH max (%)" required>
                  <input
                    id="zn-hmax"
                    type="number"
                    step="1"
                    value={zHMax}
                    onChange={(e) => setZHMax(e.target.value)}
                    className={inputClasses}
                    required
                  />
                </FormField>
              </div>
              <div className="sm:col-span-2">
                <button type="submit" disabled={busy} className={buttonClasses('secondary')}>
                  Save monitoring zone
                </button>
              </div>
            </form>
          </section>
        ) : null}
      </div>

      <section
        aria-label="Environmental reading and excursion history"
        tabIndex={0}
        className="border-border shadow-card focus-visible:outline-royal overflow-x-auto rounded-(--radius-card) border bg-white focus-visible:outline-2"
      >
        <div className="border-border border-b px-4 py-3">
          <h2 className="text-navy text-sm font-semibold">
            Environmental reading &amp; excursion history
          </h2>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-border bg-bg text-muted border-b uppercase">
            <tr>
              <th className="px-4 py-2.5 font-medium">Recorded</th>
              <th className="px-4 py-2.5 font-medium">Zone</th>
              <th className="px-4 py-2.5 font-medium">Temp (°C)</th>
              <th className="px-4 py-2.5 font-medium">Humidity (%)</th>
              <th className="px-4 py-2.5 font-medium">Status</th>
              <th className="px-4 py-2.5 font-medium">Recorded by / Notes</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {data.logs.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-muted px-4 py-6 text-center">
                  No readings logged yet.
                </td>
              </tr>
            ) : (
              data.logs.map((l) => (
                <tr key={l.id} className={l.isExcursion ? 'bg-status-overdue-bg/25' : undefined}>
                  <td className="text-muted px-4 py-2.5 whitespace-nowrap tabular-nums">
                    {formatDate(new Date(l.recordedAt), timeZone)}
                  </td>
                  <td className="text-navy px-4 py-2.5 font-medium">
                    {l.zoneCode} · {l.zoneName}
                  </td>
                  <td className="text-navy px-4 py-2.5 font-mono tabular-nums">
                    {l.temperatureC.toFixed(1)} °C
                  </td>
                  <td className="text-navy px-4 py-2.5 font-mono tabular-nums">
                    {l.humidityPct.toFixed(1)} %
                  </td>
                  <td className="px-4 py-2.5">
                    {l.isExcursion ? (
                      <span className="bg-status-overdue-bg text-status-overdue inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                        <AlertTriangle size={12} aria-hidden="true" />
                        EXCURSION
                      </span>
                    ) : (
                      <span className="bg-status-ok-bg text-status-ok inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold">
                        <CheckCircle2 size={12} aria-hidden="true" />
                        IN LIMITS
                      </span>
                    )}
                  </td>
                  <td className="text-muted px-4 py-2.5">
                    {l.recordedByName}
                    {l.excursionNotes ? ` — ${l.excursionNotes}` : ''}
                    {l.correctiveActionTaken ? ` (Action: ${l.correctiveActionTaken})` : ''}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
    </div>
  );
}
