import type { Metadata } from 'next';
import { PageHeader } from '@/components/ui/page-header';
import { ProfileClient } from '@/components/profile/profile-client';
import { requireActiveSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Profile' };

export default async function ProfilePage() {
  const session = await requireActiveSession();
  return (
    <>
      <PageHeader title="Profile & security" />
      <ProfileClient user={session.user} />
    </>
  );
}
