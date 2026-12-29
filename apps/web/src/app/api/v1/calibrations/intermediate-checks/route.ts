import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import {
  createIntermediateCheck,
  listIntermediateChecks,
} from '@/server/calibration-workflow-service';
import { defineApiRoute, parseJsonBody, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  equipmentId: z.uuid().optional(),
});

const createSchema = z.object({
  equipmentId: z.uuid(),
  referenceStandardId: z.uuid().nullable().optional(),
  checkedOn: z.string().refine(isIsoDate, 'invalid_iso_date'),
  checkMethod: z.string().trim().min(2).max(180),
  measuredValue: z.number().finite(),
  referenceValue: z.number().finite(),
  unit: z.string().trim().min(1).max(40),
  toleranceLimit: z.number().finite().positive(),
  controlNotes: z.string().trim().max(1000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'calibration:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await listIntermediateChecks({
      equipmentId: query.equipmentId,
      scope: actorScopeFromSession(session),
    });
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
    const data = await createIntermediateCheck(scopedActor(session, ipAddress, requestId), body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
