import { z } from 'zod';
import { CAPA_STATUSES, isIsoDate } from '@toolcare/domain';
import { createCapaRecord, updateCapaStatus } from '@/server/qms-governance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  nonconformityId: z.uuid().nullable().optional(),
  internalAuditId: z.uuid().nullable().optional(),
  complaintId: z.uuid().nullable().optional(),
  title: z.string().trim().min(2).max(200),
  actionPlan: z.string().trim().min(5).max(3000),
  rootCauseSummary: z.string().trim().max(2000).nullable().optional(),
  ownerUserId: z.uuid().optional(),
  targetDate: z.string().refine(isIsoDate, 'invalid_iso_date'),
});

const patchSchema = z.object({
  id: z.uuid(),
  status: z.enum(CAPA_STATUSES),
  effectivenessReviewNotes: z.string().trim().max(2000).nullable().optional(),
});

export const POST = defineApiRoute(
  { auth: 'session', permission: 'nonconformity:update' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createCapaRecord({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute(
  { auth: 'session', permission: 'nonconformity:approve_release' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, patchSchema);
    await updateCapaStatus({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
