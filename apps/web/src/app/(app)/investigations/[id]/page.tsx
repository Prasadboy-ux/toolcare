import { hasPermission, isUuid } from '@toolcare/domain';
import { notFound } from 'next/navigation';
import { InvestigationDetailClient } from '@/components/calibrations/investigation-detail-client';
import { PageHeader } from '@/components/ui/page-header';
import { getInvestigationById } from '@/server/calibration-service';
import { requireActiveSession } from '@/server/page-auth';
import { AppError } from '@/server/route-guard';

export default async function InvestigationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireActiveSession('investigation:read');
  const { id } = await params;
  if (!isUuid(id)) notFound();

  let inv;
  try {
    inv = await getInvestigationById(id);
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={`Investigation — ${inv.equipmentCode}`} />
      <InvestigationDetailClient
        initial={inv}
        canUpdate={hasPermission(session.user.role, 'investigation:update')}
        canDecide={hasPermission(session.user.role, 'investigation:decide')}
      />
    </div>
  );
}
