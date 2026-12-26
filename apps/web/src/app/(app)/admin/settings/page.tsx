import type { Metadata } from 'next';
import { SettingsClient } from '@/components/admin/settings-client';
import { PageHeader } from '@/components/ui/page-header';
import { requireActiveSession } from '@/server/page-auth';
import { getCompanySettings } from '@/server/settings-service';

export const metadata: Metadata = { title: 'Settings' };

export default async function AdminSettingsPage() {
  await requireActiveSession('settings:read');
  const settings = await getCompanySettings();
  return (
    <>
      <PageHeader title="Settings" />
      <SettingsClient initial={settings} />
    </>
  );
}
