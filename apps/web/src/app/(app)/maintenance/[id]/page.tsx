import { hasPermission, isUuid, todayInTimeZone } from '@toolcare/domain';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { MaintenanceDetailClient } from '@/components/maintenance/maintenance-detail-client';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { actorScopeFromSession } from '@/server/authorization';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
import { getMaintenanceById } from '@/server/maintenance-service';
import { requireActiveSession } from '@/server/page-auth';
import { AppError } from '@/server/route-guard';

export default async function MaintenanceDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireActiveSession('maintenance:read');
  const { id } = await params;
  if (!isUuid(id)) notFound();

  let record;
  try {
    record = await getMaintenanceById(id, undefined, actorScopeFromSession(session));
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    if (error instanceof AppError && error.code === 'FORBIDDEN') redirect('/403');
    throw error;
  }

  const canUpdate = hasPermission(session.user.role, 'maintenance:update');
  const canComplete = hasPermission(session.user.role, 'maintenance:complete');
  const certs =
    record.completionStatus === 'OPEN' && (canUpdate || canComplete)
      ? await getDb().certificate.findMany({
          where: { deletedAt: null },
          select: { id: true, originalFilename: true },
          orderBy: { uploadedAt: 'desc' },
          take: 50,
        })
      : [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Maintenance — ${record.title}`}
        action={
          <Link href={`/equipment/${record.equipmentId}`} className={buttonClasses('secondary')}>
            Back to equipment
          </Link>
        }
      />
      <MaintenanceDetailClient
        initial={record}
        canUpdate={canUpdate}
        canComplete={canComplete}
        defaultDate={todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE)}
        certificates={certs}
      />
    </div>
  );
}
