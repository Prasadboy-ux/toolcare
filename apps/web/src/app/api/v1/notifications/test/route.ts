import { sendTestNotificationToSelf } from '@/server/notifications-service';
import { defineApiRoute } from '@/server/route-guard';

export const POST = defineApiRoute(
  { auth: 'session', permission: 'notification:test' },
  async ({ session, ipAddress, requestId }) => {
    await sendTestNotificationToSelf({
      id: session.user.id,
      email: session.user.email,
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
