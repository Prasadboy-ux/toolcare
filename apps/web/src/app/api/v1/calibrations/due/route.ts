import { z } from 'zod';
import { actorScopeFromSession } from '@/server/authorization';
import { listDueCalibrations } from '@/server/calibration-service';
import { defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  days: z.coerce.number().int().min(1).max(365).optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'calibration:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const result = await listDueCalibrations({
      days: query.days,
      scope: actorScopeFromSession(session),
    });
    return Response.json(result, {
      headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
    });
  },
);
