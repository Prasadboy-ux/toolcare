import { z } from 'zod';
import { getCalibrationTrends } from '@/server/dashboard-service';
import { defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  months: z.coerce.number().int().optional().default(12),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'dashboard:read' },
  async ({ request, requestId }) => {
    const { months } = parseSearchParams(new URL(request.url), querySchema);
    const data = await getCalibrationTrends(months);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
