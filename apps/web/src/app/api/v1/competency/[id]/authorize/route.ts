import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { authorizeCompetency } from '@/server/resource-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({ authorize: z.boolean() });

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'competency:authorize', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    await authorizeCompetency(
      { id: session.user.id, ipAddress, requestId },
      params.id,
      body.authorize,
    );
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
