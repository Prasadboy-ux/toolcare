import type { Metadata } from 'next';
import { newUuidV7 } from '@toolcare/domain';
import { SecurityMonitoringClient } from '@/components/admin/security-monitoring-client';
import { PageHeader } from '@/components/ui/page-header';
import { getAdminSecurityOverview } from '@/server/admin-security-service';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Security monitoring' };

export default async function AdminSecurityPage() {
  const session = await requireActiveSession('security:read');
  const overview = await getAdminSecurityOverview({
    id: session.user.id,
    ipAddress: null,
    requestId: newUuidV7(),
  });

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Security monitoring"
        subtitle="Failed and successful login attempts, suspicious IP credential-stuffing alerts, MFA events, rate-limit events, and privileged audit activity."
      />
      <SecurityMonitoringClient initial={overview} timeZone={getEnv().APP_TIME_ZONE} />
    </div>
  );
}
