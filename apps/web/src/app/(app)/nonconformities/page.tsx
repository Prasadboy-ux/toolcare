import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { NonconformitiesClient } from '@/components/v2/nonconformities-client';
import { actorScopeFromSession, equipmentScopeWhere } from '@/server/authorization';
import { getDb } from '@/server/db';
import { requireActiveSession } from '@/server/page-auth';
import { listNonconformities } from '@/server/qms-governance-service';

export const metadata: Metadata = { title: 'Nonconformity & CAPA' };

export default async function NonconformitiesPage() {
  const session = await requireActiveSession('nonconformity:read');
  const scope = actorScopeFromSession(session);
  const eqScope = equipmentScopeWhere(scope);
  const db = getDb();

  const [data, equipments] = await Promise.all([
    listNonconformities({ db, scope }),
    db.equipment.findMany({
      where: { deletedAt: null, ...(eqScope ? eqScope : {}) },
      select: { id: true, equipmentCode: true, name: true },
      orderBy: { equipmentCode: 'asc' },
      take: 200,
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Nonconforming work, CAPA &amp; complaints (ISO 7.9, 7.10, 8.7)"
        subtitle="Control out-of-tolerance containment, prior measurement impact reviews, CAPA effectiveness verification, and authorized release."
      />
      <NonconformitiesClient
        initialData={data}
        equipments={equipments}
        canCreate={hasPermission(session.user.role, 'nonconformity:create')}
        canUpdate={hasPermission(session.user.role, 'nonconformity:update')}
        canApproveRelease={hasPermission(session.user.role, 'nonconformity:approve_release')}
      />
    </div>
  );
}
