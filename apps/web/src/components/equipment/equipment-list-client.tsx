'use client';

import { Download, Gauge, Plus, SlidersHorizontal, X } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { EQUIPMENT_STATUSES, formatCalendarDate, type EquipmentStatus } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { Pagination } from '@/components/ui/pagination';
import { SortableTh, TableSkeletonRows, type SortDirection } from '@/components/ui/sortable-table';
import { StatusBadge } from '@/components/ui/status-badge';
import { apiRequest } from '@/lib/api-client';
import type { EquipmentSortField } from '@/server/equipment-service';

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
  const [rows, setRows] = useState<EquipmentItem[] | null>(null);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState(initialSearch);
  const [status, setStatus] = useState<string>(initialStatus);
  const [departmentId, setDepartmentId] = useState(initialDepartmentId);
  const [locationId, setLocationId] = useState(initialLocationId);
  const [categoryId, setCategoryId] = useState(initialCategoryId);
  const [restrictedOnly, setRestrictedOnly] = useState<'' | 'true' | 'false'>(
    initialRestrictedOnly,
  );
  const [sortBy, setSortBy] = useState<EquipmentSortField | null>('equipmentCode');
  const [sortDir, setSortDir] = useState<SortDirection>('asc');
  const [sortAnnouncement, setSortAnnouncement] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  const [departments, setDepartments] = useState<Option[]>([]);
  const [locations, setLocations] = useState<Option[]>([]);
  const [categories, setCategories] = useState<Option[]>([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const activeFilterCount = [status, departmentId, locationId, categoryId, restrictedOnly].filter(
    Boolean,
  ).length;
  const hasAnyFilter = Boolean(search.trim()) || activeFilterCount > 0;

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
    const controller = new AbortController();
    const timer = setTimeout(
      () => {
        const qs = new URLSearchParams({ page: String(page), pageSize: '25' });
        if (search.trim()) qs.set('search', search.trim());
        if (status) qs.set('status', status);
        if (departmentId) qs.set('departmentId', departmentId);
        if (locationId) qs.set('locationId', locationId);
        if (categoryId) qs.set('categoryId', categoryId);
        if (restrictedOnly) qs.set('restrictedOnly', restrictedOnly);
        if (sortBy) {
          qs.set('sortBy', sortBy);
          qs.set('sortDir', sortDir);
        }

        void apiRequest<{ data: EquipmentItem[]; meta: { total: number } }>(
          `/api/v1/equipment?${qs.toString()}`,
          { signal: controller.signal },
        ).then((res) => {
          if (controller.signal.aborted) return;
          setFetching(false);
          if (!res.ok) {
            setError(res.error.message);
            return;
          }
          setError(null);
          setRows(res.data.data);
          setTotal(res.data.meta.total);
        });
      },
      search.trim() ? 200 : 0,
    );

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [page, search, status, departmentId, locationId, categoryId, restrictedOnly, sortBy, sortDir]);

  function handleSort(key: EquipmentSortField, label: string) {
    setPage(1);
    setFetching(true);
    if (sortBy !== key) {
      setSortBy(key);
      setSortDir('asc');
      setSortAnnouncement(`Sorted by ${label}, ascending.`);
    } else if (sortDir === 'asc') {
      setSortDir('desc');
      setSortAnnouncement(`Sorted by ${label}, descending.`);
    } else {
      setSortBy('equipmentCode');
      setSortDir('asc');
      setSortAnnouncement('Sort reset to code, ascending.');
    }
  }

  function clearFilters() {
    setPage(1);
    setSearch('');
    setStatus('');
    setDepartmentId('');
    setLocationId('');
    setCategoryId('');
    setRestrictedOnly('');
    setFetching(true);
  }

  const exportParams = new URLSearchParams();
  if (search.trim()) exportParams.set('search', search.trim());
  if (status) exportParams.set('status', status);
  if (departmentId) exportParams.set('departmentId', departmentId);
  if (locationId) exportParams.set('locationId', locationId);
  if (categoryId) exportParams.set('categoryId', categoryId);
  if (restrictedOnly) exportParams.set('restrictedOnly', restrictedOnly);
  const exportHref = `/api/v1/equipment/export.csv${exportParams.toString() ? `?${exportParams.toString()}` : ''}`;

  const instrumentCountLabel =
    total === 1 ? '1 active instrument' : `${total.toLocaleString('en-US')} active instruments`;

  const renderEmptyMessage = () => (
    <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
      <div className="bg-bg text-navy border-border flex size-10 items-center justify-center rounded-full border">
        <Gauge size={20} aria-hidden="true" />
      </div>
      {hasAnyFilter ? (
        <>
          <p className="text-navy text-sm font-semibold">No matching equipment</p>
          <p className="text-muted text-sm">
            Try adjusting or clearing your search and active filters.
          </p>
          <button type="button" onClick={clearFilters} className={buttonClasses('secondary')}>
            Clear filters
          </button>
        </>
      ) : (
        <>
          <p className="text-navy text-sm font-semibold">No equipment registered yet</p>
          <p className="text-muted text-sm">
            Add your first measuring instrument to track calibration schedules and status.
          </p>
          {canCreate ? (
            <Link href="/equipment/new" className={buttonClasses('primary')}>
              <Plus size={16} aria-hidden="true" />
              Add equipment
            </Link>
          ) : null}
        </>
      )}
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-muted text-sm tabular-nums">{instrumentCountLabel}</p>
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

      {/* Filter bar: Search inline on mobile with collapsible Filters toggle */}
      <div className="border-border flex flex-col gap-4 rounded-(--radius-card) border bg-white p-4">
        <div className="flex items-end gap-2 md:hidden">
          <FormField id="eq-search-mobile" label="Search" className="flex-1">
            <input
              id="eq-search-mobile"
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
                setFetching(true);
              }}
              placeholder="Code, name, serial…"
              className={inputClasses}
            />
          </FormField>
          <button
            type="button"
            aria-expanded={mobileFiltersOpen}
            onClick={() => setMobileFiltersOpen((v) => !v)}
            className={buttonClasses('secondary')}
          >
            <SlidersHorizontal size={16} aria-hidden="true" />
            <span>{activeFilterCount > 0 ? `Filters (${activeFilterCount})` : 'Filters'}</span>
          </button>
        </div>

        <div
          className={`grid gap-4 md:grid-cols-3 ${mobileFiltersOpen ? 'grid' : 'hidden md:grid'}`}
        >
          <FormField id="eq-search" label="Search" className="hidden md:flex">
            <input
              id="eq-search"
              type="search"
              value={search}
              onChange={(e) => {
                setPage(1);
                setSearch(e.target.value);
                setFetching(true);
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
                setFetching(true);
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
          <FormField id="eq-restriction" label="Restriction">
            <select
              id="eq-restriction"
              value={restrictedOnly}
              onChange={(e) => {
                setPage(1);
                setRestrictedOnly(e.target.value as '' | 'true' | 'false');
                setFetching(true);
              }}
              className={selectClasses}
            >
              <option value="">All</option>
              <option value="true">Restricted only</option>
              <option value="false">Unrestricted only</option>
            </select>
          </FormField>
          <FormField id="eq-dept" label="Department">
            <select
              id="eq-dept"
              value={departmentId}
              onChange={(e) => {
                setPage(1);
                setDepartmentId(e.target.value);
                setFetching(true);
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
                setFetching(true);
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
                setFetching(true);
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

        {hasAnyFilter ? (
          <div className="flex justify-end">
            <button type="button" onClick={clearFilters} className={buttonClasses('ghost')}>
              <X size={14} aria-hidden="true" />
              Clear filters
            </button>
          </div>
        ) : null}
      </div>

      {error ? (
        <p
          role="alert"
          className="bg-status-overdue-bg text-status-overdue rounded-lg px-4 py-3 text-sm font-medium"
        >
          {error}
        </p>
      ) : null}

      {/* Desktop / tablet sortable sticky-header table */}
      <div
        role="region"
        aria-label="Equipment table"
        tabIndex={0}
        className="border-border hidden max-h-[70vh] overflow-auto rounded-(--radius-card) border bg-white md:block"
      >
        <span className="sr-only" aria-live="polite">
          {sortAnnouncement}
        </span>
        <table className="w-full border-separate border-spacing-0 text-left text-sm">
          <thead>
            <tr>
              <SortableTh
                sortKey="equipmentCode"
                label="Code"
                activeKey={sortBy}
                direction={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                sortKey="name"
                label="Instrument"
                activeKey={sortBy}
                direction={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                sortKey="department"
                label="Department"
                activeKey={sortBy}
                direction={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                sortKey="location"
                label="Location"
                activeKey={sortBy}
                direction={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                sortKey="nextDueDate"
                label="Next due"
                activeKey={sortBy}
                direction={sortDir}
                onSort={handleSort}
              />
              <SortableTh
                sortKey="currentStatus"
                label="Status"
                activeKey={sortBy}
                direction={sortDir}
                onSort={handleSort}
              />
            </tr>
          </thead>
          <tbody className={fetching && rows !== null ? 'opacity-60 transition-opacity' : ''}>
            {rows === null ? (
              <TableSkeletonRows columns={6} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={6}>{renderEmptyMessage()}</td>
              </tr>
            ) : (
              rows.map((item) => (
                <tr key={item.id} className="hover:bg-bg/50 transition-colors duration-150">
                  <td className="border-border border-b px-4 py-3 font-mono text-xs font-semibold whitespace-nowrap">
                    <Link
                      href={`/equipment/${item.id}`}
                      className="text-royal-strong hover:underline"
                    >
                      {item.equipmentCode}
                    </Link>
                  </td>
                  <td className="border-border border-b px-4 py-3">
                    <div className="text-navy font-medium">{item.name}</div>
                    <div className="text-muted text-xs">
                      {item.manufacturer} {item.model} · S/N {item.serialNumber}
                    </div>
                  </td>
                  <td className="border-border text-navy border-b px-4 py-3">
                    {item.departmentName}
                  </td>
                  <td className="border-border text-muted border-b px-4 py-3">
                    {item.locationName}
                  </td>
                  <td className="border-border text-navy border-b px-4 py-3 whitespace-nowrap tabular-nums">
                    {item.calibrationRequired && item.nextDueDate
                      ? formatCalendarDate(item.nextDueDate)
                      : item.calibrationRequired
                        ? 'Not yet calibrated'
                        : 'Not required'}
                  </td>
                  <td className="border-border border-b px-4 py-3">
                    <StatusBadge status={item.currentStatus} restricted={item.restrictedUse} />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Mobile card list (375px) */}
      <div
        className={`flex flex-col gap-3 md:hidden ${
          fetching && rows !== null ? 'opacity-60 transition-opacity' : ''
        }`}
      >
        {rows === null ? (
          <div className="border-border rounded-(--radius-card) border bg-white p-4">
            <div className="bg-bg h-4 w-24 rounded" />
            <div className="bg-bg mt-2 h-4 w-48 rounded" />
          </div>
        ) : rows.length === 0 ? (
          <div className="border-border rounded-(--radius-card) border bg-white">
            {renderEmptyMessage()}
          </div>
        ) : (
          rows.map((item) => (
            <Link
              key={item.id}
              href={`/equipment/${item.id}`}
              className="border-border hover:border-royal/50 flex flex-col gap-2 rounded-(--radius-card) border bg-white p-4 transition-colors duration-150"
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
                <span className="text-navy font-medium tabular-nums">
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
