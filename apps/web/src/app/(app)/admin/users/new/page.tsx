import type { Metadata } from 'next';
import { NewUserClient } from '@/components/admin/new-user-client';
import { PageHeader } from '@/components/ui/page-header';
import { getDb } from '@/server/db';
import { requireActiveSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'New user' };

export default async function NewUserPage() {
  const session = await requireActiveSession('user:create');
  const departments = await getDb().department.findMany({
    where: { deletedAt: null },
    select: { id: true, name: true },
    orderBy: { name: 'asc' },
  });
  return (
    <>
      <PageHeader title="New user" />
      <NewUserClient actorRole={session.user.role} departments={departments} />
    </>
  );
}
