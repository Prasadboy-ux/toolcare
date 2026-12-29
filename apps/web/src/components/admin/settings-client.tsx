'use client';

import { Database, ShieldCheck } from 'lucide-react';
import { useState } from 'react';
import { formatDate } from '@toolcare/domain';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';
import type { CompanySettingsDto } from '@/server/settings-service';

interface SystemStatusPayload {
  database: {
    healthy: boolean;
    leastPrivilegeAppRoleEnforced: boolean;
    appendOnlyAuditTriggersActive: boolean;
  };
  storage: {
    writable: boolean;
    privateOutsideWebRoot: boolean;
    uploadMaxBytes: number;
  };
  securityConfig: {
    environment: string;
    httpsEnforced: boolean;
    trustProxy: boolean;
    trustedProxyHops: number;
    sessionIdleMinutes: number;
    sessionAbsoluteHours: number;
    reauthWindowMinutes: number;
    schedulerEnabled: boolean;
    passwordHashing: string;
    mfaCipher: string;
    sessionRotationActive?: boolean;
    mfaKeyRotationActive?: boolean;
  };
  backupAndMaintenance: {
    retentionYears: number;
    reminderSendHourLocal: number;
    maintenanceMode: boolean;
    maintenanceBanner: string | null;
    lastBackupCheckedAt: string | null;
    scriptAvailable: string;
    stats: {
      users: number;
      equipment: number;
      certificates: number;
      calibrations: number;
      auditLogs: number;
      failedNotifications: number;
      openNonconformities: number;
    };
  };
}

export function SettingsClient({
  initial,
  initialSystemStatus,
  canManageSystem = false,
  timeZone = 'UTC',
}: {
  initial: CompanySettingsDto;
  initialSystemStatus?: SystemStatusPayload;
  canManageSystem?: boolean;
  timeZone?: string;
}) {
  const [companyName, setCompanyName] = useState(initial.companyName);
  const [dueWindow, setDueWindow] = useState(String(initial.calibrationDueWindowDays));
  const [reminderWindows, setReminderWindows] = useState(initial.reminderWindowDays.join(', '));
  const [requireCert, setRequireCert] = useState(initial.requireCertificateOnCalibration);
  const [requireCompetencyForApproval, setRequireCompetencyForApproval] = useState(
    initial.requireCompetencyForApproval,
  );
  const [requireMfaForApproval, setRequireMfaForApproval] = useState(initial.requireMfaForApproval);
  const [retentionYears, setRetentionYears] = useState(String(initial.retentionYears));
  const [sendHour, setSendHour] = useState(String(initial.reminderSendHourLocal));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);

  const [systemStatus, setSystemStatus] = useState<SystemStatusPayload | undefined>(
    initialSystemStatus,
  );
  const [maintenanceMode, setMaintenanceMode] = useState(
    initialSystemStatus?.backupAndMaintenance.maintenanceMode ?? false,
  );
  const [maintenanceBanner, setMaintenanceBanner] = useState(
    initialSystemStatus?.backupAndMaintenance.maintenanceBanner ?? '',
  );
  const [systemMsg, setSystemMsg] = useState<string | null>(null);
  const [systemReauthAction, setSystemReauthAction] = useState<(() => Promise<void>) | null>(null);

  async function save() {
    setMessage(null);
    const parsedWindows = reminderWindows
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isInteger(n) && n > 0 && n <= 365);
    const res = await apiRequest('/api/v1/admin/settings', {
      method: 'PATCH',
      body: {
        companyName: companyName.trim(),
        calibrationDueWindowDays: Number(dueWindow),
        reminderWindowDays: parsedWindows,
        requireCertificateOnCalibration: requireCert,
        requireCompetencyForApproval,
        requireMfaForApproval,
        retentionYears: Number(retentionYears),
        reminderSendHourLocal: Number(sendHour),
      },
    });
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setReauthOpen(true);
        return;
      }
      setMessage({ ok: false, text: res.error.message });
      return;
    }
    setReauthOpen(false);
    setMessage({ ok: true, text: 'Settings saved.' });
  }

  async function saveMaintenance(markBackupVerifiedNow = false) {
    setSystemMsg(null);
    const res = await apiRequest<{ data: SystemStatusPayload }>('/api/v1/admin/system-status', {
      method: 'PATCH',
      body: {
        maintenanceMode,
        maintenanceBanner: maintenanceBanner.trim() || null,
        markBackupVerifiedNow,
      },
    });
    if (!res.ok) {
      if (res.error.code === 'REAUTH_REQUIRED') {
        setSystemReauthAction(() => () => saveMaintenance(markBackupVerifiedNow));
        return;
      }
      setSystemMsg(res.error.message);
      return;
    }
    setSystemReauthAction(null);
    setSystemStatus(res.data.data);
    setSystemMsg(
      markBackupVerifiedNow
        ? 'Backup verification timestamp & maintenance configuration updated.'
        : 'Maintenance configuration updated.',
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
        className="border-border shadow-card flex flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
      >
        <h2 className="text-navy text-base font-semibold">Operational &amp; retention policy</h2>
        {message ? (
          <p
            role="alert"
            className={`rounded-lg p-3 text-sm font-medium ${
              message.ok
                ? 'bg-status-available-bg text-status-available'
                : 'bg-status-overdue-bg text-status-overdue'
            }`}
          >
            {message.text}
          </p>
        ) : null}

        <FormField id="st-company" label="Company name" required>
          <input
            id="st-company"
            type="text"
            value={companyName}
            onChange={(e) => setCompanyName(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField
          id="st-due"
          label="Calibration due window (days)"
          helper="Equipment due within this many days gets status CALIBRATION_DUE and feeds the dashboard KPI label (C-08)."
          required
        >
          <input
            id="st-due"
            type="number"
            min={1}
            max={365}
            value={dueWindow}
            onChange={(e) => setDueWindow(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField
          id="st-reminders"
          label="Reminder email windows (days, comma-separated)"
          helper="Separate from the CALIBRATION_DUE status window. Example: 30, 14, 7."
          required
        >
          <input
            id="st-reminders"
            type="text"
            value={reminderWindows}
            onChange={(e) => setReminderWindows(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField id="st-hour" label="Daily reminder hour (local time, 0–23)" required>
          <input
            id="st-hour"
            type="number"
            min={0}
            max={23}
            value={sendHour}
            onChange={(e) => setSendHour(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <FormField
          id="st-retention"
          label="Retention period (years)"
          helper="Minimum 7 years recommended (D-10). Physical files are never auto-deleted."
          required
        >
          <input
            id="st-retention"
            type="number"
            min={1}
            max={50}
            value={retentionYears}
            onChange={(e) => setRetentionYears(e.target.value)}
            className={inputClasses}
            required
          />
        </FormField>

        <label className="text-navy flex min-h-11 items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={requireCert}
            onChange={(e) => setRequireCert(e.target.checked)}
            className="size-4 accent-royal"
          />
          <span>Require certificate attachment before recording a calibration (D-12)</span>
        </label>

        <label className="text-navy flex min-h-11 items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={requireCompetencyForApproval}
            onChange={(e) => setRequireCompetencyForApproval(e.target.checked)}
            className="size-4 accent-royal"
          />
          <span>
            Require active personnel competency authorization for independent review/approval
            (F-025)
          </span>
        </label>

        <label className="text-navy flex min-h-11 items-center gap-3 text-sm font-medium">
          <input
            type="checkbox"
            checked={requireMfaForApproval}
            onChange={(e) => setRequireMfaForApproval(e.target.checked)}
            className="size-4 accent-royal"
          />
          <span>Require enrolled TOTP MFA for calibration &amp; certificate approvals (F-025)</span>
        </label>

        <div className="mt-2">
          <button type="submit" className={buttonClasses('primary')}>
            Save settings
          </button>
        </div>
      </form>

      <ReauthDialog
        open={reauthOpen}
        actionLabel="update company settings"
        onVerified={save}
        onCancel={() => setReauthOpen(false)}
      />

      {systemStatus ? (
        <div className="flex flex-col gap-5">
          <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-6">
            <div className="flex items-center gap-2">
              <ShieldCheck size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-base font-semibold">
                Security configuration (read-only)
              </h2>
            </div>
            <dl className="grid grid-cols-[190px_1fr] gap-y-2 text-xs">
              <dt className="text-muted">Environment</dt>
              <dd className="text-navy font-mono">{systemStatus.securityConfig.environment}</dd>
              <dt className="text-muted">HTTPS / HSTS</dt>
              <dd className="text-navy font-medium">
                {systemStatus.securityConfig.httpsEnforced ? 'HTTPS enforced' : 'HTTP development'}
              </dd>
              <dt className="text-muted">Reverse proxy IP trust</dt>
              <dd className="text-navy font-medium">
                {systemStatus.securityConfig.trustProxy
                  ? `Enabled (${systemStatus.securityConfig.trustedProxyHops} hop)`
                  : 'Disabled (direct connection IP)'}
              </dd>
              <dt className="text-muted">Session lifecycle</dt>
              <dd className="text-navy font-medium tabular-nums">
                {systemStatus.securityConfig.sessionIdleMinutes} min idle /{' '}
                {systemStatus.securityConfig.sessionAbsoluteHours} h absolute /{' '}
                {systemStatus.securityConfig.reauthWindowMinutes} min re-auth
              </dd>
              <dt className="text-muted">Password hashing</dt>
              <dd className="text-navy font-medium">
                {systemStatus.securityConfig.passwordHashing}
              </dd>
              <dt className="text-muted">MFA cipher</dt>
              <dd className="text-navy font-medium">{systemStatus.securityConfig.mfaCipher}</dd>
              <dt className="text-muted">Secret rotation window</dt>
              <dd className="text-navy font-medium">
                Session:{' '}
                {systemStatus.securityConfig.sessionRotationActive
                  ? 'Dual-key active'
                  : 'Single active'}{' '}
                · MFA:{' '}
                {systemStatus.securityConfig.mfaKeyRotationActive
                  ? 'Dual-key active'
                  : 'Single active'}
              </dd>
              <dt className="text-muted">Upload size limit</dt>
              <dd className="text-navy font-medium tabular-nums">
                {Math.round(systemStatus.storage.uploadMaxBytes / (1024 * 1024))} MB
              </dd>
            </dl>
          </section>

          <section className="border-border shadow-card flex flex-col gap-3 rounded-(--radius-card) border bg-white p-6">
            <div className="flex items-center gap-2">
              <Database size={18} className="text-royal-strong" aria-hidden="true" />
              <h2 className="text-navy text-base font-semibold">Backup &amp; maintenance status</h2>
            </div>

            {systemMsg ? (
              <p role="status" className="bg-bg text-navy rounded-lg p-3 text-xs font-medium">
                {systemMsg}
              </p>
            ) : null}

            <dl className="grid grid-cols-[190px_1fr] gap-y-2 text-xs">
              <dt className="text-muted">PostgreSQL connection</dt>
              <dd className="text-navy font-medium">
                {systemStatus.database.healthy ? 'Healthy' : 'Error'}
              </dd>
              <dt className="text-muted">App role / append-only audit</dt>
              <dd className="text-navy font-medium">
                {systemStatus.database.leastPrivilegeAppRoleEnforced
                  ? 'Least privilege'
                  : 'Standard'}{' '}
                ·{' '}
                {systemStatus.database.appendOnlyAuditTriggersActive
                  ? 'Triggers active'
                  : 'Inactive'}
              </dd>
              <dt className="text-muted">Private file vault</dt>
              <dd className="text-navy font-medium">
                {systemStatus.storage.writable ? 'Writable' : 'Read/Write Error'}
              </dd>
              <dt className="text-muted">Backup / restore tool</dt>
              <dd className="text-navy font-mono">
                {systemStatus.backupAndMaintenance.scriptAvailable}
              </dd>
              <dt className="text-muted">Last backup verification</dt>
              <dd className="text-navy font-medium">
                {systemStatus.backupAndMaintenance.lastBackupCheckedAt
                  ? formatDate(
                      new Date(systemStatus.backupAndMaintenance.lastBackupCheckedAt),
                      timeZone,
                    )
                  : 'Not yet recorded'}
              </dd>
            </dl>

            {canManageSystem ? (
              <div className="border-border mt-2 flex flex-col gap-3 border-t pt-4">
                <label className="text-navy flex items-center gap-2 text-xs font-medium">
                  <input
                    type="checkbox"
                    checked={maintenanceMode}
                    onChange={(e) => setMaintenanceMode(e.target.checked)}
                    className="size-4 accent-royal"
                  />
                  Maintenance window banner active
                </label>
                <FormField id="st-maint-banner" label="Maintenance notice banner">
                  <input
                    id="st-maint-banner"
                    type="text"
                    value={maintenanceBanner}
                    onChange={(e) => setMaintenanceBanner(e.target.value)}
                    placeholder="Optional notice shown to administrators during scheduled maintenance"
                    className={inputClasses}
                  />
                </FormField>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => void saveMaintenance(false)}
                    className={buttonClasses('secondary')}
                  >
                    Save maintenance notice
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveMaintenance(true)}
                    className={buttonClasses('primary')}
                  >
                    Record backup verified now
                  </button>
                </div>
              </div>
            ) : null}

            <ReauthDialog
              open={systemReauthAction !== null}
              actionLabel="update system maintenance or backup verification status"
              onVerified={async () => {
                if (systemReauthAction) await systemReauthAction();
              }}
              onCancel={() => setSystemReauthAction(null)}
            />
          </section>
        </div>
      ) : null}
    </div>
  );
}
