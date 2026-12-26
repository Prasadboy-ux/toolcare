'use client';

import { useState } from 'react';
import { buttonClasses } from '@/components/ui/button';
import { FormField, inputClasses } from '@/components/ui/form-field';
import { ReauthDialog } from '@/components/ui/reauth-dialog';
import { apiRequest } from '@/lib/api-client';
import type { CompanySettingsDto } from '@/server/settings-service';

export function SettingsClient({ initial }: { initial: CompanySettingsDto }) {
  const [companyName, setCompanyName] = useState(initial.companyName);
  const [dueWindow, setDueWindow] = useState(String(initial.calibrationDueWindowDays));
  const [reminderWindows, setReminderWindows] = useState(initial.reminderWindowDays.join(', '));
  const [requireCert, setRequireCert] = useState(initial.requireCertificateOnCalibration);
  const [retentionYears, setRetentionYears] = useState(String(initial.retentionYears));
  const [sendHour, setSendHour] = useState(String(initial.reminderSendHourLocal));
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [reauthOpen, setReauthOpen] = useState(false);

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

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
      className="border-border shadow-card flex max-w-2xl flex-col gap-4 rounded-(--radius-card) border bg-white p-6"
    >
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

      <label className="flex min-h-11 items-center gap-3 text-sm font-medium text-navy">
        <input
          type="checkbox"
          checked={requireCert}
          onChange={(e) => setRequireCert(e.target.checked)}
          className="size-4 accent-royal"
        />
        <span>Require certificate attachment before recording a calibration (D-12)</span>
      </label>

      <div className="mt-2">
        <button type="submit" className={buttonClasses('primary')}>
          Save settings
        </button>
      </div>

      <ReauthDialog
        open={reauthOpen}
        actionLabel="update company settings"
        onVerified={save}
        onCancel={() => setReauthOpen(false)}
      />
    </form>
  );
}
