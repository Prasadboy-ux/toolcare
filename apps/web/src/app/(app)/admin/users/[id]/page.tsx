import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasPermission, isUuid } from '@toolcare/domain';
import { UserDetailClient } from '@/components/admin/user-detail-client';
import { PageHeader } from '@/components/ui/page-header';
import { getDb } from '@/server/db';
import { requireActiveSession } from '@/server/page-auth';
import { getUserById } from '@/server/users-service';

export const metadata: Metadata = { title: 'User detail' };

export default async function UserDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireActiveSession('user:read');
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const db = getDb();
  let user;
  try {
    user = await getUserById(id, { db });
  } catch {
    notFound();
  }

  const [departments, activity] = await Promise.all([
    db.department.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    hasPermission(session.user.role, 'audit:read')
      ? db.auditLog.findMany({
          where: { OR: [{ actorUserId: id }, { entityType: 'user', entityId: id }] },
          orderBy: { occurredAt: 'desc' },
          take: 30,
          select: { id: true, occurredAt: true, action: true, entityType: true, entityId: true },
        })
      : Promise.resolve([]),
  ]);

  return (
    <>
      <PageHeader title={user.fullName} />
      <UserDetailClient
        initialUser={user}
        actorId={session.user.id}
        actorRole={session.user.role}
        departments={departments}
        activity={activity.map((r) => ({
          ...r,
          id: r.id.toString(),
          occurredAt: r.occurredAt.toISOString(),
        }))}
      />
    </>
  );
}
