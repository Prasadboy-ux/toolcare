import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { createReferenceStandard, listReferenceStandards } from '@/server/traceability-service';

const createSchema = z.object({
  standardCode: z.string().trim().min(2).max(60),
  name: z.string().trim().min(2).max(180),
  manufacturer: z.string().trim().min(1).max(120),
  serialNumber: z.string().trim().min(1).max(120),
  parameter: z.string().trim().min(1).max(120),
  measurementRange: z.string().trim().min(1).max(150),
  calibrationCertNumber: z.string().trim().max(120).nullable().optional(),
  calibratedByProviderId: z.uuid().nullable().optional(),
  calibratedOn: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  expiresOn: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  nmiTraceabilityRef: z.string().trim().max(255).nullable().optional(),
  uncertaintyStatement: z.string().trim().max(255).nullable().optional(),
  equipmentId: z.uuid().nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'traceability:read' },
  async ({ requestId }) => {
    const data = await listReferenceStandards();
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
    const data = await createReferenceStandard({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
