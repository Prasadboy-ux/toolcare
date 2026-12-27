import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { CompetencyClient } from '@/components/v2/competency-client';
import { getDb } from '@/server/db';
import { requireActiveSession } from '@/server/page-auth';
import { listCompetencyOverview } from '@/server/resource-service';

export const metadata: Metadata = { title: 'Personnel competency' };

export default async function CompetencyPage() {
  const session = await requireActiveSession('competency:read');
  const db = getDb();

  const [overview, users] = await Promise.all([
    listCompetencyOverview(db),
    db.user.findMany({
      where: { deletedAt: null, status: 'ACTIVE' },
      include: { role: { select: { name: true } } },
      orderBy: { fullName: 'asc' },
      take: 200,
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Personnel competency &amp; authorization (ISO 6.2)"
        subtitle="Track qualification levels, training effectiveness evaluations, authorization expiry, and formal release authorizations."
      />
      <CompetencyClient
        initialData={overview}
        users={users.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          roleName: u.role.name,
        }))}
        canManage={hasPermission(session.user.role, 'competency:manage')}
        canAuthorize={hasPermission(session.user.role, 'competency:authorize')}
      />
    </div>
  );
}
