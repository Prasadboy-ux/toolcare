import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import {
  getIlacG24Recommendation,
  saveIlacG24IntervalReview,
} from '@/server/calibration-workflow-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const reviewSchema = z.object({
  proposedIntervalDays: z.number().int().min(1).max(3650),
  technicalJustification: z.string().trim().min(10).max(2000),
  applyImmediately: z.boolean().optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'calibration:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await getIlacG24Recommendation(
      params.id,
      undefined,
      actorScopeFromSession(session),
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'equipment:update' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, reviewSchema);
    const data = await saveIlacG24IntervalReview(
      scopedActor(session, ipAddress, requestId),
      params.id,
      body,
    );
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
