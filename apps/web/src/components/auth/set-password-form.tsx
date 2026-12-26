'use client';

import { AlertCircle, CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface SetPasswordFormProps {
  mode: 'reset' | 'activate';
  token: string;
}

export function SetPasswordForm({ mode, token }: SetPasswordFormProps) {
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (password.length < 12) {
      setError('Password must be at least 12 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }
    setBusy(true);
    const endpoint =
      mode === 'reset' ? '/api/v1/auth/password-reset/confirm' : '/api/v1/auth/activate';
    const res = await apiRequest(endpoint, { method: 'POST', body: { token, password } });
    setBusy(false);
    if (!res.ok) {
      setError(
        res.error.code === 'VALIDATION_FAILED'
          ? 'Choose a stronger password that has not been used recently.'
          : 'This link is invalid or has expired.',
      );
      return;
    }
    setDone(true);
  }

  if (done) {
    return (
      <div className="flex flex-col gap-4 text-center">
        <div className="bg-status-available-bg text-status-available mx-auto flex size-12 items-center justify-center rounded-full">
          <CheckCircle2 size={24} aria-hidden="true" />
        </div>
        <h1 className="text-navy text-xl font-semibold">
          {mode === 'reset' ? 'Password updated' : 'Account activated'}
        </h1>
        <p className="text-muted text-sm">
          {mode === 'reset'
            ? 'All previous sessions have been signed out. Sign in with your new password.'
            : 'Your password has been set. You can now sign in to ToolCare.'}
        </p>
        <Link href="/login" className={`${buttonClasses('primary')} w-full`}>
          Go to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-4">
      <h1 className="text-navy text-xl font-semibold">
        {mode === 'reset' ? 'Set new password' : 'Activate your account'}
      </h1>
      {error ? (
        <div
          role="alert"
          className="bg-status-overdue-bg text-status-overdue flex items-start gap-2 rounded-lg p-3 text-sm font-medium"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}
      <FormField
        id="new-password"
        label="New password"
        helper="At least 12 characters. A passphrase of four random words works well."
        required
      >
        <input
          id="new-password"
          type="password"
          autoComplete="new-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          className={inputClasses}
          required
        />
      </FormField>
      <FormField id="confirm-password" label="Confirm password" required>
        <input
          id="confirm-password"
          type="password"
          autoComplete="new-password"
          value={confirm}
          onChange={(e) => setConfirm(e.target.value)}
          className={inputClasses}
          required
        />
      </FormField>
      <button type="submit" disabled={busy} className={`${buttonClasses('primary')} w-full`}>
        {busy ? 'Saving…' : mode === 'reset' ? 'Update password' : 'Activate account'}
      </button>
    </form>
  );
}
