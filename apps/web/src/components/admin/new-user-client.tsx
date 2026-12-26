'use client';

import { AlertCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ROLES, ROLE_LABELS, type RoleName } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses, selectClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface NewUserClientProps {
  actorRole: RoleName;
  departments: readonly { id: string; name: string }[];
}

export function NewUserClient({ actorRole, departments }: NewUserClientProps) {
  const router = useRouter();
  const assignableRoles =
    actorRole === 'SUPER_ADMIN' ? ROLES : ROLES.filter((r) => r !== 'SUPER_ADMIN');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [role, setRole] = useState<RoleName>('VIEWER');
  const [departmentId, setDepartmentId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    const res = await apiRequest<{ data: { id: string } }>('/api/v1/admin/users', {
      method: 'POST',
      body: {
        username: username.trim(),
        email: email.trim(),
        fullName: fullName.trim(),
        role,
        departmentId: departmentId || null,
      },
    });
    setBusy(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    router.push(`/admin/users/${res.data.data.id}`);
    router.refresh();
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="border-border shadow-card flex max-w-xl flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
    >
      {error ? (
        <div
          role="alert"
          className="bg-status-overdue-bg text-status-overdue flex items-start gap-2 rounded-lg p-3 text-sm font-medium"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <FormField id="nu-fullname" label="Full name" required>
        <input
          id="nu-fullname"
          type="text"
          value={fullName}
          onChange={(e) => setFullName(e.target.value)}
          className={inputClasses}
          required
        />
      </FormField>
      <FormField
        id="nu-username"
        label="Username"
        helper="Letters, numbers, dot, underscore or hyphen."
        required
      >
        <input
          id="nu-username"
          type="text"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          className={inputClasses}
          required
        />
      </FormField>
      <FormField
        id="nu-email"
        label="Email address"
        helper="A single-use 72-hour activation link is emailed here."
        required
      >
        <input
          id="nu-email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClasses}
          required
        />
      </FormField>
      <FormField id="nu-role" label="Role" required>
        <select
          id="nu-role"
          value={role}
          onChange={(e) => setRole(e.target.value as RoleName)}
          className={selectClasses}
        >
          {assignableRoles.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABELS[r]}
            </option>
          ))}
        </select>
      </FormField>
      <FormField id="nu-dept" label="Department">
        <select
          id="nu-dept"
          value={departmentId}
          onChange={(e) => setDepartmentId(e.target.value)}
          className={selectClasses}
        >
          <option value="">No department</option>
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </select>
      </FormField>

      <div className="mt-2 flex flex-wrap gap-3">
        <button type="submit" disabled={busy} className={buttonClasses('primary')}>
          {busy ? 'Creating…' : 'Create and send activation'}
        </button>
        <Link href="/admin/users" className={buttonClasses('secondary')}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
