import { z } from 'zod';
import { ISO_APPLICABILITY_MODES, ISO_COMPLIANCE_STATUSES, isIsoDate } from '@toolcare/domain';
import {
  listComplianceRequirements,
  updateComplianceRequirement,
} from '@/server/compliance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const patchSchema = z.object({
  id: z.uuid(),
  applicability: z.enum(ISO_APPLICABILITY_MODES).optional(),
  implementationStatus: z.enum(ISO_COMPLIANCE_STATUSES).optional(),
  responsibleDepartmentId: z.uuid().nullable().optional(),
  responsibleUserId: z.uuid().nullable().optional(),
  supportingProcedure: z.string().trim().max(255).nullable().optional(),
  relatedRecordsSummary: z.string().trim().max(300).nullable().optional(),
  gapDescription: z.string().trim().max(2000).nullable().optional(),
  correctiveActionRef: z.string().trim().max(120).nullable().optional(),
  nextReviewDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'compliance:read' },
  async ({ requestId }) => {
    const data = await listComplianceRequirements();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute(
  { auth: 'session', permission: 'compliance:update' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, patchSchema);
    await updateComplianceRequirement({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
