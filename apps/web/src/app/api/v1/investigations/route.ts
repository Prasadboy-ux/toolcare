import { z } from 'zod';
import { actorScopeFromSession } from '@/server/authorization';
import { listInvestigations } from '@/server/calibration-service';
import { defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  status: z.enum(['OPEN', 'CLOSED']).optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'investigation:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await listInvestigations({ ...query, scope: actorScopeFromSession(session) });
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
