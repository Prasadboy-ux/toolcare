import { z } from 'zod';
import { addComplianceEvidence } from '@/server/compliance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  requirementId: z.uuid(),
  title: z.string().trim().min(2).max(200),
  evidenceType: z.string().trim().min(2).max(60),
  referencePath: z.string().trim().max(255).nullable().optional(),
  certificateId: z.uuid().nullable().optional(),
  documentRevisionId: z.uuid().nullable().optional(),
  notes: z.string().trim().max(1000).nullable().optional(),
});

export const POST = defineApiRoute(
  { auth: 'session', permission: 'compliance:update' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const created = await addComplianceEvidence(
      { id: session.user.id, ipAddress, requestId },
      body,
    );
    return Response.json(
      { data: created },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
