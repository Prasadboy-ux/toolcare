import { InvestigationsTable } from '@/components/calibrations/investigations-table';
import { PageHeader } from '@/components/ui/page-header';
import { actorScopeFromSession } from '@/server/authorization';
import { listInvestigations } from '@/server/calibration-service';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function InvestigationsPage() {
  const session = await requireActiveSession('investigation:read');
  const items = await listInvestigations({ scope: actorScopeFromSession(session) });
  const timeZone = getEnv().APP_TIME_ZONE;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Investigations" />
      <InvestigationsTable
        rows={items.map((inv) => ({
          id: inv.id,
          equipmentCode: inv.equipmentCode,
          equipmentName: inv.equipmentName,
          triggerResult: inv.triggerResult,
          status: inv.status,
          openedAt: inv.openedAt,
          decision: inv.decision,
        }))}
        timeZone={timeZone}
      />
    </div>
  );
}
