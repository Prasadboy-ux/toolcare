import { hasPermission } from '@toolcare/domain';
import { listUserNotifications } from '@/server/notifications-service';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  { auth: 'session', permission: 'notification:read' },
  async ({ session, requestId }) => {
    const result = await listUserNotifications(
      session.user.id,
      hasPermission(session.user.role, 'settings:read'),
    );
    return Response.json(result, {
      headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
    });
  },
);
