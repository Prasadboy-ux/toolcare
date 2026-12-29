import { z } from 'zod';
import { actorScopeFromSession, scopedActor } from '@/server/authorization';
import { defineApiRoute, parseJsonBody, parseSearchParams } from '@/server/route-guard';
import { createTraceabilityLink, listTraceabilityLinks } from '@/server/traceability-service';

const querySchema = z.object({
  equipmentId: z.uuid().optional(),
});

const createSchema = z.object({
  equipmentId: z.uuid(),
  calibrationRecordId: z.uuid(),
  providerId: z.uuid().nullable().optional(),
  certificateId: z.uuid().nullable().optional(),
  referenceStandardId: z.uuid().nullable().optional(),
  parentLinkId: z.uuid().nullable().optional(),
  siEvidenceRef: z.string().trim().max(255).nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'traceability:read' },
  async ({ request, session, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await listTraceabilityLinks({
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
  { auth: 'session', permission: 'traceability:manage' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createTraceabilityLink(scopedActor(session, ipAddress, requestId), body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
