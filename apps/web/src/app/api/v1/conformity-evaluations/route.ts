import { z } from 'zod';
import { DECISION_RULES, isUuid } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { evaluateConformity, listConformityEvaluations } from '@/server/conformity-service';
import { AppError, defineApiRoute, parseJsonBody, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  calibrationRecordId: z.uuid(),
});

const createSchema = z.object({
  calibrationRecordId: z.uuid(),
  decisionRule: z.enum(DECISION_RULES),
  measuredValue: z.number().finite(),
  unit: z.string().trim().min(1).max(40),
  lowerLimit: z.number().finite().nullable().optional(),
  upperLimit: z.number().finite().nullable().optional(),
  expandedUncertainty: z.number().finite().min(0),
  sourceObservationId: z.uuid().nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'calibration:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await listConformityEvaluations(
      query.calibrationRecordId,
      undefined,
      actorScopeFromSession(session),
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'calibration:record' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const { calibrationRecordId, ...rest } = body;
    if (!isUuid(calibrationRecordId)) throw new AppError('NOT_FOUND');
    const data = await evaluateConformity(
      scopedActor(session, ipAddress, requestId),
      calibrationRecordId,
      rest,
    );
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
