import { isUuid } from '@toolcare/domain';
import { adminRevokeSingleSession } from '@/server/admin-security-service';
import { PRIVILEGED_ADMIN_LIMIT_PER_MIN } from '@/server/rate-limit';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const POST = defineApiRoute<{ id: string }>(
  {
    auth: 'session',
    permission: 'security:manage_sessions',
    requireReauth: true,
    rateLimit: { limit: PRIVILEGED_ADMIN_LIMIT_PER_MIN, windowMs: 60_000, keyPrefix: 'adm-rev' },
  },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await adminRevokeSingleSession(
      { id: session.user.id, role: session.user.role, ipAddress, requestId },
      params.id,
    );
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
