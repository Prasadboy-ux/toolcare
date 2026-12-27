import { z } from 'zod';
import { approveGovernanceItem } from '@/server/qms-governance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  kind: z.enum(['INTERNAL_AUDIT', 'MANAGEMENT_REVIEW']),
  id: z.uuid(),
  findingsCount: z.number().int().min(0).optional(),
  nonconformitiesRaised: z.number().int().min(0).optional(),
  summary: z.string().trim().max(3000).nullable().optional(),
});

export const POST = defineApiRoute(
  { auth: 'session', permission: 'governance:approve', requireReauth: true },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    await approveGovernanceItem({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
