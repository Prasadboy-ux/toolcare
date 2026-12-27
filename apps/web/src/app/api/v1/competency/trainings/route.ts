import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import { createTrainingRecord } from '@/server/resource-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  userId: z.uuid(),
  courseTitle: z.string().trim().min(2).max(200),
  providerName: z.string().trim().min(2).max(150),
  completedOn: z.string().refine(isIsoDate, 'invalid_iso_date'),
  effectivenessEval: z.string().trim().max(2000).nullable().optional(),
});

export const POST = defineApiRoute(
  { auth: 'session', permission: 'competency:manage' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    const data = await createTrainingRecord({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
