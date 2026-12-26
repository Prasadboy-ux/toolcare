'use client';

import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface MasterRow {
  id: string;
  code: string;
  name: string;
  description?: string | null;
  headUserId?: string | null;
  headUserName?: string | null;
}

interface UserOption {
  id: string;
  fullName: string;
  status: string;
}

interface MasterDataClientProps {
  kind: 'departments' | 'locations' | 'categories';
  singularLabel: string;
  apiBase: string;
  canReadUsers?: boolean;
}

export function MasterDataClient({
  kind,
  singularLabel,
  apiBase,
  canReadUsers = false,
}: MasterDataClientProps) {
  const [rows, setRows] = useState<MasterRow[]>([]);
  const [users, setUsers] = useState<UserOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<MasterRow | null>(null);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [headUserId, setHeadUserId] = useState('');
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [deleting, setDeleting] = useState<MasterRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void apiRequest<{ data: MasterRow[] }>(apiBase).then((res) => {
      if (cancelled) return;
      setLoading(false);
      if (!res.ok) {
        setError(res.error.message);
        return;
      }
      setError(null);
      setRows(res.data.data);
    });
    return () => {
      cancelled = true;
    };
  }, [apiBase, reloadTick]);

  useEffect(() => {
    if (kind !== 'departments' || !canReadUsers) return;
    let cancelled = false;
    void apiRequest<{ data: UserOption[] }>('/api/v1/admin/users?page=1&pageSize=100').then(
      (res) => {
        if (cancelled || !res.ok) return;
        setUsers(res.data.data.filter((u) => u.status === 'ACTIVE'));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [kind, canReadUsers]);

  function openCreate() {
    setEditing(null);
    setCode('');
    setName('');
    setDescription('');
    setHeadUserId('');
    setFormError(null);
    setModalOpen(true);
  }

  function openEdit(row: MasterRow) {
    setEditing(row);
    setCode(row.code);
    setName(row.name);
    setDescription(row.description ?? '');
    setHeadUserId(row.headUserId ?? '');
    setFormError(null);
    setModalOpen(true);
  }

  async function handleSave(event: React.FormEvent) {
    event.preventDefault();
    setFormError(null);
    if (!code.trim() || name.trim().length < 2) {
      setFormError('Code and name (at least 2 characters) are required.');
      return;
    }
    setSaving(true);
    const payload =
      kind === 'departments'
        ? {
            code: code.trim().toUpperCase(),
            name: name.trim(),
            headUserId: headUserId || null,
          }
        : {
            code: code.trim().toUpperCase(),
            name: name.trim(),
            description: description.trim() || null,
          };

    const res = editing
      ? await apiRequest(`${apiBase}/${editing.id}`, { method: 'PATCH', body: payload })
      : await apiRequest(apiBase, { method: 'POST', body: payload });
    setSaving(false);

    if (!res.ok) {
      setFormError(res.error.message);
      return;
    }
    setModalOpen(false);
    setReloadTick((t) => t + 1);
  }

  async function handleDelete() {
    if (!deleting) return;
    setDeleteBusy(true);
    setError(null);
    const res = await apiRequest(`${apiBase}/${deleting.id}`, { method: 'DELETE' });
    setDeleteBusy(false);
    setDeleting(null);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    setReloadTick((t) => t + 1);
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="text-muted text-sm">{rows.length} active</p>
        <button type="button" onClick={openCreate} className={buttonClasses('primary')}>
          <Plus size={16} aria-hidden="true" />
          Add {singularLabel}
        </button>
      </div>

      {error ? (
        <p role="alert" className="text-status-overdue text-sm font-medium">
          {error}
        </p>
      ) : null}

      <div className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white">
        <table className="w-full text-left text-sm">
          <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Code</th>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">
                {kind === 'departments' ? 'Department head' : 'Description'}
              </th>
              <th className="px-4 py-3 text-right font-medium">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {loading ? (
              <tr>
                <td colSpan={4} className="text-muted px-4 py-8 text-center">
                  Loading…
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={4} className="text-muted px-4 py-8 text-center">
                  No {singularLabel.toLowerCase()} records yet.
                </td>
              </tr>
            ) : (
              rows.map((row) => (
                <tr key={row.id} className="hover:bg-bg/50">
                  <td className="text-navy px-4 py-3 font-mono text-xs font-medium">{row.code}</td>
                  <td className="text-navy px-4 py-3 font-medium">{row.name}</td>
                  <td className="text-muted px-4 py-3">
                    {kind === 'departments' ? (row.headUserName ?? '—') : (row.description ?? '—')}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => openEdit(row)}
                        aria-label={`Edit ${row.name}`}
                        className={buttonClasses('secondary')}
                      >
                        <Pencil size={14} aria-hidden="true" />
                        <span className="hidden sm:inline">Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleting(row)}
                        aria-label={`Delete ${row.name}`}
                        className={buttonClasses('destructive')}
                      >
                        <Trash2 size={14} aria-hidden="true" />
                        <span className="hidden sm:inline">Delete</span>
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {modalOpen ? (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="master-modal-title"
          className="bg-navy/50 fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div className="border-border shadow-popover w-full max-w-md rounded-(--radius-card) border bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 id="master-modal-title" className="text-navy text-lg font-semibold">
                {editing ? `Edit ${singularLabel}` : `Add ${singularLabel}`}
              </h2>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setModalOpen(false)}
                className="text-muted hover:text-navy inline-flex size-9 items-center justify-center rounded-lg"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSave(e)} noValidate className="flex flex-col gap-4">
              {formError ? (
                <p role="alert" className="text-status-overdue text-sm font-medium">
                  {formError}
                </p>
              ) : null}

              <FormField id="master-code" label="Code" required>
                <input
                  id="master-code"
                  type="text"
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>

              <FormField id="master-name" label="Name" required>
                <input
                  id="master-name"
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className={inputClasses}
                  required
                />
              </FormField>

              {kind === 'departments' ? (
                canReadUsers ? (
                  <FormField id="master-head" label="Department head">
                    <select
                      id="master-head"
                      value={headUserId}
                      onChange={(e) => setHeadUserId(e.target.value)}
                      className={inputClasses}
                    >
                      <option value="">None assigned</option>
                      {users.map((u) => (
                        <option key={u.id} value={u.id}>
                          {u.fullName}
                        </option>
                      ))}
                    </select>
                  </FormField>
                ) : null
              ) : (
                <FormField id="master-desc" label="Description">
                  <input
                    id="master-desc"
                    type="text"
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    className={inputClasses}
                  />
                </FormField>
              )}

              <div className="mt-2 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className={buttonClasses('secondary')}
                >
                  Cancel
                </button>
                <button type="submit" disabled={saving} className={buttonClasses('primary')}>
                  {saving ? 'Saving…' : 'Save'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        open={deleting !== null}
        title={`Delete ${singularLabel}?`}
        description={`Soft-delete "${deleting?.name ?? ''}". Deletion is blocked if active records reference it.`}
        confirmLabel="Delete"
        busy={deleteBusy}
        onCancel={() => setDeleting(null)}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}
