import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { UncertaintyClient } from '@/components/v2/uncertainty-client';
import { getDb } from '@/server/db';
import { requireActiveSession } from '@/server/page-auth';
import { listUncertaintyBudgets } from '@/server/uncertainty-service';

export const metadata: Metadata = { title: 'Measurement uncertainty' };

export default async function UncertaintyPage() {
  const session = await requireActiveSession('uncertainty:read');
  const db = getDb();

  const [budgets, equipments] = await Promise.all([
    listUncertaintyBudgets(db),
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
        title="Measurement uncertainty budgets (ISO 7.6)"
        subtitle="Document Type A/B uncertainty budgets, Welch-Satterthwaite degrees of freedom, and ILAC P14 expanded uncertainty with immutable revision approval."
      />
      <UncertaintyClient
        initialBudgets={budgets}
        equipments={equipments}
        canCreate={hasPermission(session.user.role, 'uncertainty:create')}
        canApprove={hasPermission(session.user.role, 'uncertainty:approve')}
      />
    </div>
  );
}
