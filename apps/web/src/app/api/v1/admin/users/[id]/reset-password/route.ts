import { isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute } from '@/server/route-guard';
import { adminTriggerPasswordReset } from '@/server/users-service';

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'user:reset_password', requireReauth: true },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await adminTriggerPasswordReset(
      { id: session.user.id, role: session.user.role, ipAddress, requestId },
      params.id,
    );
    return Response.json(
      { ok: true },
      { status: 202, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
