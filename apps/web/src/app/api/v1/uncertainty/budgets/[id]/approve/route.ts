import { isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute } from '@/server/route-guard';
import { approveUncertaintyBudget } from '@/server/uncertainty-service';

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'uncertainty:approve', requireReauth: true },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await approveUncertaintyBudget({ id: session.user.id, ipAddress, requestId }, params.id);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
