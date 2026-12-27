import type { Metadata } from 'next';
import { SessionsClient } from '@/components/admin/sessions-client';
import { PageHeader } from '@/components/ui/page-header';
import { listActiveSessions } from '@/server/admin-security-service';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export const metadata: Metadata = { title: 'Active sessions' };

export default async function AdminSessionsPage() {
  const session = await requireActiveSession('security:manage_sessions');
  const sessions = await listActiveSessions(session.sessionId);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Active session management"
        subtitle="Inspect authenticated user sessions and terminate suspicious or stale sessions with step-up verification."
      />
      <SessionsClient initial={sessions} timeZone={getEnv().APP_TIME_ZONE} />
    </div>
  );
}
