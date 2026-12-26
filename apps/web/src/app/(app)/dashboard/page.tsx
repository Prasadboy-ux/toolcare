import { hasPermission } from '@toolcare/domain';
import { DashboardClient } from '@/components/dashboard/dashboard-client';
import { PageHeader } from '@/components/ui/page-header';
import {
  getCalibrationTrends,
  getDashboardSummary,
  getDepartmentSummary,
} from '@/server/dashboard-service';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function DashboardPage() {
  const session = await requireActiveSession('dashboard:read');
  const isAdmin = hasPermission(session.user.role, 'audit:read');
  const canCreateEquipment = hasPermission(session.user.role, 'equipment:create');
  const [summary, trends, departments] = await Promise.all([
    getDashboardSummary({ includeAdminMetrics: isAdmin }),
    getCalibrationTrends(12),
    getDepartmentSummary(),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Dashboard" />
      <DashboardClient
        summary={summary}
        initialTrends={trends}
        departments={departments}
        timeZone={getEnv().APP_TIME_ZONE}
        showAdminBanner={isAdmin}
        canCreateEquipment={canCreateEquipment}
      />
    </div>
  );
}
