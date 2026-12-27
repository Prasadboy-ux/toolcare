'use client';

import { AlertCircle, CheckCircle2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ROLE_LABELS, type RoleName } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';

interface ProfileClientProps {
  user: {
    readonly fullName: string;
    readonly username: string;
    readonly email: string;
    readonly role: RoleName;
    readonly departmentName: string | null;
    readonly mfaEnabled: boolean;
    readonly mfaMandatory: boolean;
  };
}

export function ProfileClient({ user }: ProfileClientProps) {
  const router = useRouter();
  const [mfaEnabled, setMfaEnabled] = useState(user.mfaEnabled);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [qrData, setQrData] = useState<{ qrCodeDataUrl: string; manualKey: string } | null>(null);
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [reauthAction, setReauthAction] = useState<'disable' | 'enable' | null>(null);

  async function handleChangePassword(event: React.FormEvent) {
    event.preventDefault();
    setPwMessage(null);
    const res = await apiRequest('/api/v1/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
    if (!res.ok) {
      setPwMessage({
        ok: false,
        text:
          res.error.code === 'VALIDATION_FAILED'
            ? 'New password must be at least 12 characters and not match your last 5 passwords.'
            : 'Current password is incorrect.',
      });
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setPwMessage({ ok: true, text: 'Password updated.' });
  }

  async function handleStartMfa() {
    setMfaError(null);
    const res = await apiRequest<{ qrCodeDataUrl: string; manualKey: string }>(
      '/api/v1/auth/mfa/enroll/start',
      { method: 'POST' },
    );
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthAction('enable');
        return;
      }
      setMfaError('Could not start MFA enrollment.');
      return;
    }
    setQrData(res.data);
    setReauthAction(null);
  }

  async function handleConfirmMfa(event: React.FormEvent) {
    event.preventDefault();
    setMfaError(null);
    const res = await apiRequest<{ recoveryCodes: string[] }>('/api/v1/auth/mfa/enroll/confirm', {
      method: 'POST',
      body: { code: totpCode.trim() },
    });
    if (!res.ok) {
      setMfaError('Invalid verification code.');
      return;
    }
    setRecoveryCodes(res.data.recoveryCodes);
    setMfaEnabled(true);
    setQrData(null);
    setTotpCode('');
  }

  async function handleDisableMfa() {
    setMfaError(null);
    const res = await apiRequest('/api/v1/auth/mfa/disable', { method: 'POST' });
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthAction('disable');
        return;
      }
      setMfaError(res.error.message);
      return;
    }
    setMfaEnabled(false);
    setReauthAction(null);
  }

  async function handleLogoutAll() {
    await apiRequest('/api/v1/auth/logout-all', { method: 'POST' });
    router.push('/login');
    router.refresh();
  }

  return (
    <div className="grid max-w-3xl gap-6">
      <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
        <h2 className="text-navy text-lg font-semibold">Account details</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Full name</dt>
            <dd className="text-navy font-medium">{user.fullName}</dd>
          </div>
          <div>
            <dt className="text-muted">Username</dt>
            <dd className="text-navy font-medium">{user.username}</dd>
          </div>
          <div>
            <dt className="text-muted">Email</dt>
            <dd className="text-navy font-medium break-all">{user.email}</dd>
          </div>
          <div>
            <dt className="text-muted">Role</dt>
            <dd className="text-navy font-medium">{ROLE_LABELS[user.role]}</dd>
          </div>
          <div>
            <dt className="text-muted">Department</dt>
            <dd className="text-navy font-medium">{user.departmentName ?? 'None assigned'}</dd>
          </div>
        </dl>
      </section>

      <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
        <h2 className="text-navy text-lg font-semibold">Change password</h2>
        <form onSubmit={(e) => void handleChangePassword(e)} className="mt-4 flex flex-col gap-4">
          {pwMessage ? (
            <p
              role="alert"
              className={`flex items-center gap-2 rounded-lg p-3 text-sm font-medium ${
                pwMessage.ok
                  ? 'bg-status-available-bg text-status-available'
                  : 'bg-status-overdue-bg text-status-overdue'
              }`}
            >
              {pwMessage.ok ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              <span>{pwMessage.text}</span>
            </p>
          ) : null}
          <FormField id="cp-current" label="Current password" required>
            <input
              id="cp-current"
              type="password"
              autoComplete="current-password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <FormField
            id="cp-new"
            label="New password"
            helper="Minimum 12 characters. Cannot equal your last 5 passwords."
            required
          >
            <input
              id="cp-new"
              type="password"
              autoComplete="new-password"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className={inputClasses}
              required
            />
          </FormField>
          <div>
            <button type="submit" className={buttonClasses('primary')}>
              Update password
            </button>
          </div>
        </form>
      </section>

      <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
        <h2 className="text-navy text-lg font-semibold">Two-factor authentication (TOTP)</h2>
        <p className="text-muted mt-1 text-sm">
          Status: {mfaEnabled ? 'Enabled' : 'Not enabled'}
          {user.mfaMandatory ? ' (mandatory for your role)' : ''}
        </p>
        {mfaError ? (
          <p role="alert" className="text-status-overdue mt-3 text-sm font-medium">
            {mfaError}
          </p>
        ) : null}
        {recoveryCodes ? (
          <div className="mt-4">
            <p className="text-navy text-sm font-medium">
              Save these single-use recovery codes now:
            </p>
            <ul className="border-border bg-bg mt-2 grid grid-cols-2 gap-2 rounded-lg border p-3 font-mono text-sm">
              {recoveryCodes.map((c) => (
                <li key={c} className="text-center">
                  {c}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {!mfaEnabled && !qrData ? (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => void handleStartMfa()}
              className={buttonClasses('secondary')}
            >
              Set up authenticator app
            </button>
          </div>
        ) : null}
        {qrData ? (
          <form onSubmit={(e) => void handleConfirmMfa(e)} className="mt-4 flex flex-col gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qrData.qrCodeDataUrl} alt="Authenticator QR code" width={180} height={180} />
            <p className="text-muted text-xs break-all">
              Manual key: <code className="text-navy font-mono">{qrData.manualKey}</code>
            </p>
            <FormField id="profile-totp" label="6-digit code" required>
              <input
                id="profile-totp"
                type="text"
                inputMode="numeric"
                value={totpCode}
                onChange={(e) => setTotpCode(e.target.value)}
                className={inputClasses}
                required
              />
            </FormField>
            <div>
              <button type="submit" className={buttonClasses('primary')}>
                Confirm and enable MFA
              </button>
            </div>
          </form>
        ) : null}
        {mfaEnabled && !user.mfaMandatory ? (
          <div className="mt-4">
            <button
              type="button"
              onClick={() => void handleDisableMfa()}
              className={buttonClasses('secondary')}
            >
              Disable MFA
            </button>
          </div>
        ) : null}
      </section>

      <section className="border-border shadow-card rounded-(--radius-card) border bg-white p-6">
        <h2 className="text-navy text-lg font-semibold">Sessions</h2>
        <p className="text-muted mt-1 text-sm">
          Sign out from every browser and device where your account is currently active.
        </p>
        <div className="mt-4">
          <button
            type="button"
            onClick={() => void handleLogoutAll()}
            className={buttonClasses('destructive')}
          >
            Sign out all devices
          </button>
        </div>
      </section>

      <ReauthDialog
        open={reauthAction !== null}
        actionLabel={
          reauthAction === 'enable'
            ? 'set up two-factor authentication'
            : 'disable two-factor authentication'
        }
        onVerified={reauthAction === 'enable' ? handleStartMfa : handleDisableMfa}
        onCancel={() => setReauthAction(null)}
      />
    </div>
  );
}
