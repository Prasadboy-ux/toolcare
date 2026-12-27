import { z } from 'zod';
import { NONCONFORMITY_STATUSES } from '@toolcare/domain';
import {
  createNonconformity,
  listNonconformities,
  updateNonconformityWorkflow,
} from '@/server/qms-governance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  equipmentId: z.uuid().nullable().optional(),
  calibrationRecordId: z.uuid().nullable().optional(),
  sourceType: z.string().trim().min(2).max(50),
  severity: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL']),
  title: z.string().trim().min(2).max(200),
  description: z.string().trim().min(5).max(3000),
  asFoundCondition: z.string().trim().max(2000).nullable().optional(),
  immediateContainment: z.string().trim().max(2000).nullable().optional(),
  restrictEquipment: z.boolean().optional(),
});

const patchSchema = z.object({
  id: z.uuid(),
  status: z.enum(NONCONFORMITY_STATUSES).optional(),
  immediateContainment: z.string().trim().max(2000).nullable().optional(),
  impactAssessmentSummary: z.string().trim().max(3000).nullable().optional(),
  affectedRecordsScope: z.string().trim().max(2000).nullable().optional(),
  customerNotified: z.boolean().optional(),
  rootCauseAnalysis: z.string().trim().max(3000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'nonconformity:read' },
  async ({ requestId }) => {
    const data = await listNonconformities();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'nonconformity:create' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createNonconformity({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute(
  { auth: 'session', permission: 'nonconformity:update' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, patchSchema);
    await updateNonconformityWorkflow({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
