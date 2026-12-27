import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { hasPermission, isUuid, newUuidV7 } from '@toolcare/domain';
import { UserDetailClient } from '@/components/admin/user-detail-client';
import { PageHeader } from '@/components/ui/page-header';
import { listUserActivity } from '@/server/audit-viewer-service';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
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

  const [departments, activityResult] = await Promise.all([
    db.department.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    hasPermission(session.user.role, 'audit:read')
      ? listUserActivity({ id: session.user.id, ipAddress: null, requestId: newUuidV7() }, id, db)
      : Promise.resolve(null),
  ]);
  const activity = activityResult?.data.slice(0, 30) ?? [];
  const loginAttempts = activityResult?.loginAttempts.slice(0, 20) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={user.fullName} />
      <UserDetailClient
        initialUser={user}
        actorId={session.user.id}
        actorRole={session.user.role}
        departments={departments}
        timeZone={getEnv().APP_TIME_ZONE}
        activity={activity.map((r) => ({
          id: r.id,
          occurredAt: r.occurredAt,
          action: r.action,
          entityType: r.entityType,
          entityId: r.entityId,
        }))}
        loginAttempts={loginAttempts}
      />
    </div>
  );
}
