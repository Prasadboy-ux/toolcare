'use client';

import { Download, Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EQUIPMENT_STATUSES, formatCalendarDate, type EquipmentStatus } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { Pagination } from '@/components/ui/pagination';
import { StatusBadge } from '@/components/ui/status-badge';
import { apiRequest } from '@/lib/api-client';

interface EquipmentItem {
  id: string;
  equipmentCode: string;
  name: string;
  categoryName: string;
  manufacturer: string;
  model: string;
  serialNumber: string;
  departmentName: string;
  locationName: string;
  calibrationRequired: boolean;
  nextDueDate: string | null;
  currentStatus: EquipmentStatus;
  restrictedUse: boolean;
  restrictionText: string | null;
}

interface Option {
  id: string;
  name: string;
}

interface EquipmentListClientProps {
  canCreate: boolean;
  canExport: boolean;
  initialSearch?: string;
  initialStatus?: EquipmentStatus | '';
  initialDepartmentId?: string;
  initialLocationId?: string;
  initialCategoryId?: string;
  initialRestrictedOnly?: '' | 'true' | 'false';
}

export function EquipmentListClient({
  canCreate,
  canExport,
  initialSearch = '',
  initialStatus = '',
  initialDepartmentId = '',
  initialLocationId = '',
  initialCategoryId = '',
  initialRestrictedOnly = '',
}: EquipmentListClientProps) {
  const [rows, setRows] = useState<EquipmentItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState<string>(initialStatus);
  const [departmentId, setDepartmentId] = useState(initialDepartmentId);
  const [locationId, setLocationId] = useState(initialLocationId);
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [restrictedOnly, setRestrictedOnly] = useState<'' | 'true' | 'false'>(initialRestrictedOnly);
  const [departments, setDepartments] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ page: String(page), pageSize: '25' });
    if (search.trim()) qs.set('search', search.trim());
    if (status) qs.set('status', status);
    if (departmentId) qs.set('departmentId', departmentId);
    if (locationId) qs.set('locationId', locationId);
    if (categoryId) qs.set('categoryId', categoryId);
    if (restrictedOnly) qs.set('restrictedOnly', restrictedOnly);

    void apiRequest<{ data: EquipmentItem[]; meta: { total: number } }>(
      `/api/v1/equipment?${qs.toString()}`,
    ).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setError(null);
      setRows(res.data.data);
      setTotal(res.data.meta.total);
    });

    return () => {
      cancelled = true;
    };
  }, [page, search, status, departmentId, locationId, categoryId, restrictedOnly]);

  const exportParams = new URLSearchParams();
  if (search.trim()) exportParams.set('search', search.trim());
  if (status) exportParams.set('status', status);
  if (departmentId) exportParams.set('departmentId', departmentId);
  if (locationId) exportParams.set('locationId', locationId);
  if (categoryId) exportParams.set('categoryId', categoryId);
  if (restrictedOnly) exportParams.set('restrictedOnly', restrictedOnly);
  const exportHref = `/api/v1/equipment/export.csv${exportParams.toString() ? `?${exportParams.toString()}` : ''}`;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted text-sm">{total} active instruments</p>
        <div className="flex flex-wrap items-center gap-2">
          {canExport ? (
            <a href={exportHref} className={buttonClasses('secondary')}>
              <Download size={16} aria-hidden="true" />
              Export CSV
            </a>
          ) : null}
          {canCreate ? (
            <Link href="/equipment/new" className={buttonClasses('primary')}>
              <Plus size={16} aria-hidden="true" />
              Add equipment
            </Link>
          ) : null}
        </div>
      </div>

      <div className="border-border shadow-card grid gap-3 rounded-(--radius-card) border bg-white p-4 sm:grid-cols-2 lg:grid-cols-5">
        <FormField id="eq-search" label="Search">
          <input
            id="eq-search"
            type="search"
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
            placeholder="Code, name, serial…"
            className={inputClasses}
          />
        </FormField>
        <FormField id="eq-status" label="Status">
          <select
            id="eq-status"
            value={status}
            onChange={(e) => {
              setPage(1);
              setStatus(e.target.value);
            }}
            className={selectClasses}
          >
            <option value="">All statuses</option>
            {EQUIPMENT_STATUSES.map((s) => (
              <option key={s} value={s}>
                {s.replace(/_/g, ' ')}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="eq-dept" label="Department">
          <select
            id="eq-dept"
            value={departmentId}
            onChange={(e) => {
              setPage(1);
              setDepartmentId(e.target.value);
            }}
            className={selectClasses}
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="eq-loc" label="Location">
          <select
            id="eq-loc"
            value={locationId}
            onChange={(e) => {
              setPage(1);
              setLocationId(e.target.value);
            }}
            className={selectClasses}
          >
            <option value="">All locations</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </FormField>
        <FormField id="eq-cat" label="Category">
          <select
            id="eq-cat"
            value={categoryId}
            onChange={(e) => {
              setPage(1);
              setCategoryId(e.target.value);
            }}
            className={selectClasses}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </FormField>
      </div>

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      {/* Desktop / tablet table */}
      <div
        role="region"
        aria-label="Equipment table"
        tabIndex={0}
        className="border-border shadow-card hidden overflow-x-auto rounded-(--radius-card) border bg-white md:block"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Code</th>
              <th className="px-4 py-3 font-medium">Instrument</th>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 font-medium">Location</th>
              <th className="px-4 py-3 font-medium">Next due</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {loading ? (
              <tr>
                <td colSpan={6} className="text-muted px-4 py-8 text-center">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6} className="text-muted px-4 py-8 text-center">
                  No matching equipment records found.
                </td>
              </tr>
            ) : (
              rows.map((item) => (
                <tr key={item.id} className="hover:bg-bg/50">
                  <td className="px-4 py-3 font-mono text-xs font-semibold">
                    <Link
                      href={`/equipment/${item.id}`}
                      className="text-royal-strong hover:underline"
                    >
                      {item.equipmentCode}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-navy font-medium">{item.name}</div>
                    <div className="text-muted text-xs">
                      {item.manufacturer} {item.model} · S/N {item.serialNumber}
                    </div>
                  </td>
                  <td className="text-navy px-4 py-3">{item.departmentName}</td>
                  <td className="text-muted px-4 py-3">{item.locationName}</td>
                  <td className="text-navy px-4 py-3 whitespace-nowrap">
                    {item.calibrationRequired && item.nextDueDate
                      ? formatCalendarDate(item.nextDueDate)
                      : item.calibrationRequired
                        ? 'Not yet calibrated'
                        : 'Not required'}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={item.currentStatus} restricted={item.restrictedUse} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile card list (375px) */}
      <div className="flex flex-col gap-3 md:hidden">
        {loading ? (
          <p className="text-muted py-6 text-center text-sm">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="text-muted py-6 text-center text-sm">
            No matching equipment records found.
          </p>
        ) : (
          rows.map((item) => (
            <Link
              key={item.id}
              href={`/equipment/${item.id}`}
              className="border-border shadow-card flex flex-col gap-2 rounded-(--radius-card) border bg-white p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-royal-strong font-mono text-xs font-semibold">
                  {item.equipmentCode}
                </span>
                <StatusBadge status={item.currentStatus} restricted={item.restrictedUse} />
              </div>
              <div className="text-navy font-semibold">{item.name}</div>
              <div className="text-muted text-xs">
                {item.departmentName} · {item.locationName}
              </div>
              <div className="text-muted text-xs">
                Next due:{' '}
                <span className="text-navy font-medium">
                  {item.calibrationRequired && item.nextDueDate
                    ? formatCalendarDate(item.nextDueDate)
                    : item.calibrationRequired
                      ? 'Not yet calibrated'
                      : 'Not required'}
                </span>
              </div>
            </Link>
          ))
        )}
      </div>

      <Pagination page={page} pageSize={25} total={total} onPageChange={setPage} />
    </div>
  );
}
