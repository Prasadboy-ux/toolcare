import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import { createCompetencyRecord, listCompetencyOverview } from '@/server/resource-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  userId: z.uuid(),
  activityScope: z.string().trim().min(2).max(200),
  qualificationLevel: z.string().trim().min(2).max(120),
  educationSummary: z.string().trim().max(250).nullable().optional(),
  assessmentOutcome: z.string().trim().min(2).max(60),
  assessedOn: z.string().refine(isIsoDate, 'invalid_iso_date'),
  expiresOn: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'competency:read' },
  async ({ requestId }) => {
    const data = await listCompetencyOverview();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'competency:manage' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createCompetencyRecord({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
