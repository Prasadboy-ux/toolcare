'use client';

import { AlertCircle, Check, Copy, KeyRound, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { apiRequest } from '@/lib/api-client';

interface MfaClientProps {
  mode: 'MFA_PENDING' | 'MFA_ENROLL_REQUIRED';
}

export function MfaClient({ mode }: MfaClientProps) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [qrCodeDataUrl, setQrCodeDataUrl] = useState<string | null>(null);
  const [manualKey, setManualKey] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState(false);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [copiedCodes, setCopiedCodes] = useState(false);

  async function startEnrollment() {
    setBusy(true);
    setError(null);
    const res = await apiRequest<{ qrCodeDataUrl: string; manualKey: string }>(
      '/api/v1/auth/mfa/enroll/start',
      { method: 'POST' },
    );
    setBusy(false);
    if (!res.ok) {
      setError('Could not start MFA setup.');
      return;
    }
    setQrCodeDataUrl(res.data.qrCodeDataUrl);
    setManualKey(res.data.manualKey);
  }

  async function submitVerify(event: React.FormEvent) {
    event.preventDefault();
    setError(null);
    if (!code.trim()) {
      setError('Enter your 6-digit authenticator code or recovery code.');
      return;
    }
    setBusy(true);
    const endpoint =
      mode === 'MFA_PENDING' ? '/api/v1/auth/mfa/verify' : '/api/v1/auth/mfa/enroll/confirm';
    const res = await apiRequest<{ recoveryCodes?: string[] }>(endpoint, {
      method: 'POST',
      body: { code: code.trim() },
    });
    setBusy(false);
    if (!res.ok) {
      if (res.status === 429 || res.error.code === 'RATE_LIMITED') {
        setError('Too many invalid verification attempts. Please sign in again.');
      } else {
        setError('Invalid verification code.');
      }
      return;
    }
    if (res.data.recoveryCodes) {
      setRecoveryCodes(res.data.recoveryCodes);
      return;
    }
    router.push('/dashboard');
    router.refresh();
  }

  async function signOut() {
    await apiRequest('/api/v1/auth/logout', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  async function copyText(text: string, which: 'key' | 'codes') {
    try {
      await navigator.clipboard.writeText(text);
      if (which === 'key') {
        setCopiedKey(true);
        setTimeout(() => setCopiedKey(false), 2000);
      } else {
        setCopiedCodes(true);
        setTimeout(() => setCopiedCodes(false), 2000);
      }
    } catch {
      // Clipboard API may be restricted on insecure origins cleanly.
    }
  }

  if (recoveryCodes) {
    return (
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <KeyRound size={20} aria-hidden="true" className="text-status-available shrink-0" />
          <h1 className="text-navy text-xl font-semibold">Save your recovery codes</h1>
        </div>
        <p className="text-muted text-sm">
          Each code works once if you lose your authenticator app. Store them in a secure password
          manager — they cannot be viewed again once you leave this step.
        </p>
        <ul className="border-border bg-bg grid grid-cols-2 gap-2 rounded-lg border p-3 font-mono text-sm">
          {recoveryCodes.map((c) => (
            <li key={c} className="text-navy text-center font-medium">
              {c}
            </li>
          ))}
        </ul>
        <button
          type="button"
          onClick={() => void copyText(recoveryCodes.join('\n'), 'codes')}
          className={`${buttonClasses('secondary')} w-full`}
        >
          {copiedCodes ? (
            <>
              <Check size={16} aria-hidden="true" />
              Copied recovery codes
            </>
          ) : (
            <>
              <Copy size={16} aria-hidden="true" />
              Copy recovery codes
            </>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            router.push('/dashboard');
            router.refresh();
          }}
          className={`${buttonClasses('primary')} w-full`}
        >
          I saved my codes — continue
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center gap-2">
        <ShieldCheck size={20} aria-hidden="true" className="text-royal shrink-0" />
        <h1 className="text-navy text-xl font-semibold">
          {mode === 'MFA_PENDING' ? 'Two-factor verification' : 'Set up two-factor authentication'}
        </h1>
      </div>
      <p className="text-muted text-sm">
        {mode === 'MFA_PENDING'
          ? 'Enter the 6-digit code from your authenticator app, or a single-use recovery code.'
          : 'Your account requires TOTP multi-factor authentication before accessing ToolCare.'}
      </p>

      {error ? (
        <div
          role="alert"
          className="bg-status-overdue-bg text-status-overdue flex items-start gap-2 rounded-lg p-3 text-sm font-medium"
        >
          <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </div>
      ) : null}

      {mode === 'MFA_ENROLL_REQUIRED' && !qrCodeDataUrl ? (
        <button
          type="button"
          disabled={busy}
          onClick={() => void startEnrollment()}
          className={`${buttonClasses('primary')} w-full`}
        >
          {busy ? 'Generating…' : 'Generate authenticator QR code'}
        </button>
      ) : null}

      {qrCodeDataUrl ? (
        <div className="border-border bg-bg/50 flex flex-col items-center gap-3 rounded-lg border p-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={qrCodeDataUrl} alt="Authenticator QR code" width={196} height={196} />
          <div className="flex flex-col items-center gap-2 text-center">
            <p className="text-muted text-xs break-all">
              Manual key: <code className="text-navy font-mono font-semibold">{manualKey}</code>
            </p>
            {manualKey ? (
              <button
                type="button"
                onClick={() => void copyText(manualKey, 'key')}
                className="text-royal-strong inline-flex items-center gap-1 text-xs font-medium hover:underline"
              >
                {copiedKey ? (
                  <Check size={14} aria-hidden="true" />
                ) : (
                  <Copy size={14} aria-hidden="true" />
                )}
                {copiedKey ? 'Copied key' : 'Copy manual key'}
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {mode === 'MFA_PENDING' || qrCodeDataUrl ? (
        <form onSubmit={(e) => void submitVerify(e)} className="flex flex-col gap-4">
          <FormField
            id="mfa-code"
            label="Verification code"
            helper="6-digit TOTP code or XXXX-XXXX recovery code"
            required
          >
            <input
              id="mfa-code"
              type="text"
              inputMode="text"
              autoComplete="one-time-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <button type="submit" disabled={busy} className={`${buttonClasses('primary')} w-full`}>
            {busy ? 'Verifying…' : 'Verify and continue'}
          </button>
        </form>
      ) : null}

      <button
        type="button"
        onClick={() => void signOut()}
        className={`${buttonClasses('ghost')} w-full`}
      >
        Sign out
      </button>
    </div>
  );
}
