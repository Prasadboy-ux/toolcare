'use client';

import { useEffect, useRef, useState } from 'react';
import { apiRequest } from '@/lib/api-client';
import { buttonClasses } from './button';
import { FormField, inputClasses } from './form-field';

interface ReauthDialogProps {
  open: boolean;
  actionLabel: string;
  onVerified: () => void | Promise<void>;
  onCancel: () => void;
}

/**
 * Step-up re-authentication modal (AUTHENTICATION_AUTHORIZATION.md §2.5, D-04).
 * Triggered whenever a sensitive endpoint returns 403 REAUTH_REQUIRED.
 */
export function ReauthDialog({ open, actionLabel, onVerified, onCancel }: ReauthDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      setPassword('');
      setError(undefined);
      dialog.showModal();
    }
    if (!open && dialog.open) dialog.close();
  }, [open]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!password) {
      setError('Enter your password to continue.');
      return;
    }
    setBusy(true);
    setError(undefined);
    const res = await apiRequest('/api/v1/auth/reauthenticate', {
      method: 'POST',
      body: { password },
    });
    setBusy(false);
    if (!res.ok) {
      setError('Invalid credentials.');
      return;
    }
    setPassword('');
    await onVerified();
  }

  return (
    <dialog
      ref={ref}
      aria-labelledby="reauth-dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onCancel();
      }}
      className="sheet border-border m-auto w-[min(26rem,calc(100vw-2rem))] rounded-(--radius-card) border bg-white p-6 text-left shadow-lg"
    >
      <h2 id="reauth-dialog-title" className="text-navy text-lg font-semibold">
        Confirm your password
      </h2>
      <p className="text-muted mt-1 text-sm">
        Re-authentication is required before you can {actionLabel}.
      </p>
      <form onSubmit={(e) => void handleSubmit(e)} className="mt-4 flex flex-col gap-4">
        <FormField id="reauth-password" label="Current password" error={error} required>
          <input
            id="reauth-password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={inputClasses}
          />
        </FormField>
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={onCancel}
            className={buttonClasses('secondary')}
          >
            Cancel
          </button>
          <button type="submit" disabled={busy} className={buttonClasses('primary')}>
            {busy ? 'Checking…' : 'Verify and continue'}
          </button>
        </div>
      </form>
    </dialog>
  );
}
