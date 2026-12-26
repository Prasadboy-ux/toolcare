import { isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute } from '@/server/route-guard';
import { suspendUserAccount } from '@/server/users-service';

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'user:suspend', requireReauth: true },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const user = await suspendUserAccount(
      { id: session.user.id, role: session.user.role, ipAddress, requestId },
      params.id,
    );
    return Response.json(
      { data: user },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
