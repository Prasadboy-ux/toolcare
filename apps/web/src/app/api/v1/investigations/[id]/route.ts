import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { getInvestigationById, updateInvestigationNotes } from '@/server/calibration-service';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';

const patchSchema = z.object({
  rootCause: z.string().trim().max(4000).optional(),
  impactAssessment: z.string().trim().max(4000).optional(),
  correctiveAction: z.string().trim().max(4000).optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'investigation:read' },
  async ({ params, session, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await getInvestigationById(params.id, undefined, actorScopeFromSession(session));
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'investigation:update' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, patchSchema);
    const data = await updateInvestigationNotes(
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
