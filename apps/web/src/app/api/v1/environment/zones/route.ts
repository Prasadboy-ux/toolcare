import { z } from 'zod';
import { createEnvironmentalZone } from '@/server/resource-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(150),
  departmentId: z.uuid().nullable().optional(),
  monitoringEquipmentId: z.uuid().nullable().optional(),
  tempMinC: z.number().finite().min(-100).max(150),
  tempMaxC: z.number().finite().min(-100).max(150),
  humidityMinPct: z.number().finite().min(0).max(100),
  humidityMaxPct: z.number().finite().min(0).max(100),
});

export const POST = defineApiRoute(
  { auth: 'session', permission: 'environment:manage' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    const data = await createEnvironmentalZone({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
