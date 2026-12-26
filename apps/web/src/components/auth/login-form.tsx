'use client';

import { AlertCircle, Eye, EyeOff } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

/**
 * Login form (UI_UX_GUIDELINES.md §11, AC-AUTH-01, AC-AUTH-02, AC-AUTH-04):
 * - Password visibility toggle updates input type and accessible label.
 * - Always displays generic error text ("Invalid credentials.").
 * - No registration link.
 */
export function LoginForm() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!identifier.trim() || !password) {
      setError('Enter your email or username and password.');
      return;
    }
    setBusy(true);
    const res = await apiRequest<{ state: string; redirectTo: string }>('/api/v1/auth/login', {
      method: 'POST',
      body: { identifier: identifier.trim(), password },
    });
    setBusy(false);

    if (!res.ok) {
      setError('Invalid credentials.');
      return;
    }
    router.push(res.data.redirectTo || '/dashboard');
    router.refresh();
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-4">
      <h1 className="text-navy text-xl font-semibold">Sign in</h1>

      {error ? (
        <div
          role="alert"
          className="bg-status-overdue-bg text-status-overdue flex items-start gap-2 rounded-lg p-3 text-sm font-medium"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      <FormField id="login-identifier" label="Email or username" required>
        <input
          id="login-identifier"
          name="identifier"
          type="text"
          autoComplete="username"
          value={identifier}
          onChange={(e) => setIdentifier(e.target.value)}
          className={inputClasses}
          required
        />
      </FormField>

      <FormField id="login-password" label="Password" required>
        <div className="relative">
          <input
            id="login-password"
            name="password"
            type={showPassword ? 'text' : 'password'}
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={`${inputClasses} pe-12`}
            required
          />
          <button
            type="button"
            aria-label={showPassword ? 'Hide password' : 'Show password'}
            aria-pressed={showPassword}
            onClick={() => setShowPassword((prev) => !prev)}
            className="text-muted hover:text-navy absolute end-0 top-0 inline-flex h-full w-11 items-center justify-center rounded-e-lg"
          >
            {showPassword ? (
              <EyeOff size={18} aria-hidden="true" />
            ) : (
              <Eye size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </FormField>

      <button type="submit" disabled={busy} className={`${buttonClasses('primary')} mt-2 w-full`}>
        {busy ? 'Signing in…' : 'Sign in'}
      </button>

      <div className="text-center">
        <Link
          href="/password-reset"
          className="text-royal-strong text-sm font-medium hover:underline"
        >
          Forgot password?
        </Link>
      </div>
    </form>
  );
}
