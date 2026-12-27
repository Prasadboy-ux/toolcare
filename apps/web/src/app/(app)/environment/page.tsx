import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { EnvironmentClient } from '@/components/v2/environment-client';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';
import { listEnvironmentalOverview } from '@/server/resource-service';

export const metadata: Metadata = { title: 'Environmental monitoring' };

export default async function EnvironmentPage() {
  const session = await requireActiveSession('environment:read');
  const db = getDb();

  const [overview, departments, equipments] = await Promise.all([
    listEnvironmentalOverview(db),
    db.department.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    db.equipment.findMany({
      where: { deletedAt: null },
      select: { id: true, equipmentCode: true, name: true },
      orderBy: { equipmentCode: 'asc' },
      take: 200,
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Environmental conditions &amp; excursion alerts (ISO 6.3)"
        subtitle="Monitor temperature and relative humidity against calibrated zone bounds with immutable excursion logs and automated QA alerting."
      />
      <EnvironmentClient
        initialData={overview}
        departments={departments}
        equipments={equipments}
        canRecord={hasPermission(session.user.role, 'environment:record')}
        canManage={hasPermission(session.user.role, 'environment:manage')}
        timeZone={getEnv().APP_TIME_ZONE}
      />
    </div>
  );
}
