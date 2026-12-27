import { z } from 'zod';
import { isIsoDate, isUuid } from '@toolcare/domain';
import { verifyComplianceRequirement } from '@/server/compliance-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  approved: z.boolean(),
  nextReviewDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  reviewNotes: z.string().trim().max(2000).nullable().optional(),
});

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'compliance:verify', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, schema);
    await verifyComplianceRequirement(
      { id: session.user.id, ipAddress, requestId },
      params.id,
      body,
    );
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
