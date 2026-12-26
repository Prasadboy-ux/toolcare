import { AppShell } from '@/components/app-shell/app-shell';
import { requireActiveSession } from '@/server/page-auth';
import { getCompanySettings } from '@/server/settings-service';

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await requireActiveSession();
  const settings = await getCompanySettings();
  return (
    <AppShell
      companyName={settings.companyName}
      user={{
        fullName: session.user.fullName,
        role: session.user.role,
        permissions: session.user.permissions,
      }}
    >
      {children}
    </AppShell>
  );
}
