import { z } from 'zod';
import { INVESTIGATION_DECISIONS, isUuid } from '@toolcare/domain';
import { scopedActor } from '@/server/authorization';
import { decideInvestigation } from '@/server/calibration-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const decisionSchema = z.object({
  decision: z.enum(INVESTIGATION_DECISIONS),
  decisionNotes: z.string().trim().min(1).max(4000),
  restrictionText: z.string().trim().max(2000).nullable().optional(),
});

/** Step-up re-authentication required for investigation release decisions (AUTH §2.5). */
export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'investigation:decide', requireReauth: true },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, decisionSchema);
    const data = await decideInvestigation(
      scopedActor(session, ipAddress, requestId),
      params.id,
      body,
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
