'use client';

import { CheckCircle2 } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

export function PasswordResetRequestForm() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(undefined);
    if (!email.trim()) {
      setError('Enter your email address.');
      return;
    }
    setBusy(true);
    const res = await apiRequest('/api/v1/auth/password-reset/request', {
      method: 'POST',
      body: { email: email.trim() },
    });
    setBusy(false);
    if (!res.ok) {
      setError('Enter a valid email address.');
      return;
    }
    setSubmitted(true);
  }

  if (submitted) {
    return (
      <div className="flex flex-col gap-4 text-center">
        <div className="bg-status-available-bg text-status-available mx-auto flex size-12 items-center justify-center rounded-full">
          <CheckCircle2 size={24} aria-hidden="true" />
        </div>
        <h1 className="text-navy text-xl font-semibold">Check your email</h1>
        <p className="text-muted text-sm">
          If an active account matches that email address, a password reset link has been sent.
        </p>
        <Link href="/login" className={`${buttonClasses('secondary')} w-full`}>
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-4">
      <h1 className="text-navy text-xl font-semibold">Reset password</h1>
      <p className="text-muted text-sm">
        Enter the email address registered to your account to receive a single-use reset link.
      </p>
      <FormField id="reset-email" label="Email address" error={error} required>
        <input
          id="reset-email"
          type="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClasses}
          required
        />
      </FormField>
      <button type="submit" disabled={busy} className={`${buttonClasses('primary')} w-full`}>
        {busy ? 'Sending…' : 'Send reset link'}
      </button>
      <div className="text-center">
        <Link href="/login" className="text-royal-strong text-sm font-medium hover:underline">
          Back to sign in
        </Link>
      </div>
    </form>
  );
}
