import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { SettingsClient } from '@/components/admin/settings-client';
import { PageHeader } from '@/components/ui/page-header';
import { getSystemSecurityAndMaintenanceStatus } from '@/server/admin-security-service';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';
import { getCompanySettings } from '@/server/settings-service';

export const metadata: Metadata = { title: 'Settings & system posture' };

export default async function AdminSettingsPage() {
  const session = await requireActiveSession('settings:read');
  const [settings, systemStatus] = await Promise.all([
    getCompanySettings(),
    getSystemSecurityAndMaintenanceStatus(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Settings &amp; backup status"
        subtitle="Configure calibration windows, retention rules, security posture inspection, and backup verification status."
      />
      <SettingsClient
        initial={settings}
        initialSystemStatus={systemStatus}
        canManageSystem={hasPermission(session.user.role, 'system:backup')}
        timeZone={getEnv().APP_TIME_ZONE}
      />
    </div>
  );
}
