import { hasPermission } from '@toolcare/domain';
import { DashboardClient } from '@/components/dashboard/dashboard-client';
import { PageHeader } from '@/components/ui/page-header';
import { getCalibrationTrends, getDashboardSummary } from '@/server/dashboard-service';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function DashboardPage() {
  const session = await requireActiveSession('dashboard:read');
  const isAdmin = hasPermission(session.user.role, 'audit:read');
  const [summary, trends] = await Promise.all([
    getDashboardSummary({ includeAdminMetrics: isAdmin }),
    getCalibrationTrends(12),
  ]);

  return (
    <div className="flex flex-col gap-2">
      <PageHeader title="Dashboard" />
      <DashboardClient
        summary={summary}
        trends={trends}
        timeZone={getEnv().APP_TIME_ZONE}
        showAdminBanner={isAdmin}
      />
    </div>
  );
}
