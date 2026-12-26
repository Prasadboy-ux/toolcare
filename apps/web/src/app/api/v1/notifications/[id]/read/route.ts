import { isUuid } from '@toolcare/domain';
import { markNotificationRead } from '@/server/notifications-service';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'notification:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await markNotificationRead(session.user.id, params.id);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
