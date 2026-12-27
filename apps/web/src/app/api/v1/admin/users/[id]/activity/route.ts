import { isUuid } from '@toolcare/domain';
import { listUserActivity } from '@/server/audit-viewer-service';
import { getDb } from '@/server/db';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'audit:read' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const result = await listUserActivity(
      { id: session.user.id, ipAddress, requestId },
      params.id,
      getDb(),
    );
    if (!result) throw new AppError('NOT_FOUND');

    return Response.json(result, {
      headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
    });
  },
);
