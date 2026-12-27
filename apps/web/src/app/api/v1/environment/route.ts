import { z } from 'zod';
import { listEnvironmentalOverview, logEnvironmentalReading } from '@/server/resource-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  zoneId: z.uuid(),
  temperatureC: z.number().finite().min(-100).max(200),
  humidityPct: z.number().finite().min(0).max(100),
  excursionNotes: z.string().trim().max(2000).nullable().optional(),
  correctiveActionTaken: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'environment:read' },
  async ({ requestId }) => {
    const data = await listEnvironmentalOverview();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'environment:record' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    const data = await logEnvironmentalReading({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
