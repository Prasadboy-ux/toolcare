import type { Metadata } from 'next';
import Link from 'next/link';
import { UsersListClient } from '@/components/admin/users-list-client';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Users' };

export default async function AdminUsersPage() {
  await requireActiveSession('user:read');
  return (
    <>
      <PageHeader
        title="Users"
        action={
          <Link href="/admin/users/new" className={buttonClasses('primary')}>
            New user
          </Link>
        }
      />
      <UsersListClient />
    </>
  );
}
