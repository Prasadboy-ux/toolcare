import type { Metadata } from 'next';
import { newUuidV7 } from '@toolcare/domain';
import { AdminOverviewClient } from '@/components/admin/admin-overview-client';
import { PageHeader } from '@/components/ui/page-header';
import {
  getAdminSecurityOverview,
  getSystemSecurityAndMaintenanceStatus,
} from '@/server/admin-security-service';
import { requireActiveSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Administration overview' };

export default async function AdminOverviewPage() {
  const session = await requireActiveSession('security:read');
  const [security, system] = await Promise.all([
    getAdminSecurityOverview({
      id: session.user.id,
      ipAddress: null,
      requestId: newUuidV7(),
    }),
    getSystemSecurityAndMaintenanceStatus(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Enterprise administration overview"
        subtitle="Live authentication security metrics, database integrity, storage readiness, and governance shortcuts."
      />
      <AdminOverviewClient security={security} system={system} />
    </div>
  );
}
