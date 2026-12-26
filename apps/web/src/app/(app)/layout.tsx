import { AppShell } from '@/components/app-shell/app-shell';
import { getEnv } from '@/server/env';

// Authentication and role-aware navigation are added in phase P2.
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AppShell companyName={getEnv().COMPANY_NAME}>{children}</AppShell>;
}
