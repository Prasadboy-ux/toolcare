import { isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute } from '@/server/route-guard';
import { adminRevokeUserSessions } from '@/server/users-service';

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'user:revoke_sessions', requireReauth: true },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const revokedCount = await adminRevokeUserSessions(
      { id: session.user.id, role: session.user.role, ipAddress, requestId },
      params.id,
    );
    return Response.json(
      { ok: true, revokedCount },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
