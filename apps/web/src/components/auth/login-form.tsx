'use client';

import { AlertCircle, CheckCircle2, Clock, Eye, EyeOff, LockKeyhole } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface LoginFormProps {
  redirectTo?: string;
  notice?: 'session_expired' | 'logged_out';
}

/**
 * Enterprise Login form:
 * - Preserves adjacent keyboard tab stop from identifier -> password before optional controls.
 * - Generic authentication failure responses (prevents username/email enumeration).
 * - Displays safe session expiration / logout notices.
 * - Never embeds sensitive auth details or credentials in frontend state.
 */
export function LoginForm({ redirectTo = '/dashboard', notice }: LoginFormProps) {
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
      if (res.status === 429 || res.error.code === 'RATE_LIMITED') {
        setError('Too many sign-in attempts from this connection. Please wait and try again.');
      } else {
        setError('Invalid credentials.');
      }
      return;
    }
    const target =
      res.data.state === 'ACTIVE'
        ? redirectTo && redirectTo !== '/login'
          ? redirectTo
          : res.data.redirectTo || '/dashboard'
        : res.data.redirectTo || '/mfa';
    router.push(target);
    router.refresh();
  }

  return (
    <form onSubmit={(e) => void handleSubmit(e)} noValidate className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h1 className="text-navy text-xl font-semibold">Sign in</h1>
          <p className="text-muted mt-0.5 text-xs">
            Access your authorized ToolCare laboratory workspace.
          </p>
        </div>
        <LockKeyhole size={20} aria-hidden="true" className="text-royal shrink-0" />
      </div>

      {notice === 'session_expired' && !error ? (
        <div
          role="status"
          className="bg-status-due-bg text-status-due flex items-start gap-2 rounded-lg p-3 text-sm font-medium"
        >
          <Clock size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>Your session expired due to inactivity. Sign in again to continue.</span>
        </div>
      ) : null}

      {notice === 'logged_out' && !error ? (
        <div
          role="status"
          className="bg-status-available-bg text-status-available flex items-start gap-2 rounded-lg p-3 text-sm font-medium"
        >
          <CheckCircle2 size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>You have been signed out cleanly.</span>
        </div>
      ) : null}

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
            className="text-muted hover:text-navy absolute end-0 top-0 inline-flex h-full w-11 items-center justify-center rounded-e-lg transition-colors"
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

      <div className="flex items-center justify-between pt-1 text-xs">
        <span className="text-muted">Provisioned accounts only</span>
        <Link href="/password-reset" className="text-royal-strong font-medium hover:underline">
          Forgot password?
        </Link>
      </div>
    </form>
  );
}
