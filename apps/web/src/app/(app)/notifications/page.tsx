import { hasPermission } from '@toolcare/domain';
import { NotificationsClient } from '@/components/notifications/notifications-client';
import { PageHeader } from '@/components/ui/page-header';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function NotificationsPage() {
  const session = await requireActiveSession('notification:read');
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Notifications" />
      <NotificationsClient
        canSendTest={hasPermission(session.user.role, 'notification:test')}
        showFailedPanel={hasPermission(session.user.role, 'settings:read')}
        timeZone={getEnv().APP_TIME_ZONE}
      />
    </div>
  );
}
