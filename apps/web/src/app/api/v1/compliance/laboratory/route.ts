import { z } from 'zod';
import { getLaboratoryProfile, updateLaboratoryProfile } from '@/server/compliance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const patchSchema = z.object({
  name: z.string().trim().min(2).max(180).optional(),
  accreditationBody: z.string().trim().max(150).nullable().optional(),
  accreditationNumber: z.string().trim().max(120).nullable().optional(),
  activityScopeSummary: z.string().trim().min(5).max(3000).optional(),
  directorUserId: z.uuid().nullable().optional(),
  isAccreditedLab: z.boolean().optional(),
  orgChartSummary: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'compliance:read' },
  async ({ requestId }) => {
    const data = await getLaboratoryProfile();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute(
  { auth: 'session', permission: 'compliance:verify', requireReauth: true },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, patchSchema);
    const data = await updateLaboratoryProfile({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
