import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { PRIVILEGED_ADMIN_LIMIT_PER_MIN } from '@/server/rate-limit';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { enforceUserMfaPolicy } from '@/server/users-service';

const schema = z.object({ enforced: z.boolean() });

export const POST = defineApiRoute<{ id: string }>(
  {
    auth: 'session',
    permission: 'user:enforce_mfa',
    requireReauth: true,
    rateLimit: { limit: PRIVILEGED_ADMIN_LIMIT_PER_MIN, windowMs: 60_000, keyPrefix: 'adm-mfa' },
  },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    const data = await enforceUserMfaPolicy(
      { id: session.user.id, role: session.user.role, ipAddress, requestId },
      params.id,
      body.enforced,
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
