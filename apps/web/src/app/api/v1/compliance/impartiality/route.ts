import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import {
  createImpartialityRecord,
  listImpartialityAndConfidentiality,
} from '@/server/compliance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  recordType: z.enum(['CONFLICT_DECLARATION', 'CONFIDENTIALITY_ACK', 'IMPARTIALITY_RISK_REVIEW']),
  riskDescription: z.string().trim().max(2000).nullable().optional(),
  conflictDeclared: z.boolean().default(false),
  conflictDetails: z.string().trim().max(2000).nullable().optional(),
  confidentialitySigned: z.boolean().default(true),
  nextReviewDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'compliance:read' },
  async ({ requestId }) => {
    const data = await listImpartialityAndConfidentiality();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const created = await createImpartialityRecord(
      { id: session.user.id, ipAddress, requestId },
      body,
    );
    return Response.json(
      { data: created },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
