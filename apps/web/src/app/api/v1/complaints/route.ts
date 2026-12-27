import { z } from 'zod';
import { COMPLAINT_STATUSES, isIsoDate } from '@toolcare/domain';
import {
  createComplaint,
  listNonconformities,
  updateComplaint,
} from '@/server/qms-governance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.object({
  complainantName: z.string().trim().min(2).max(180),
  complainantContact: z.string().trim().max(255).nullable().optional(),
  receivedOn: z.string().refine(isIsoDate, 'invalid_iso_date'),
  summary: z.string().trim().min(5).max(3000),
  equipmentId: z.uuid().nullable().optional(),
});

const patchSchema = z.object({
  id: z.uuid(),
  status: z.enum(COMPLAINT_STATUSES),
  investigationNotes: z.string().trim().max(3000).nullable().optional(),
  resolutionSummary: z.string().trim().max(3000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'nonconformity:read' },
  async ({ requestId }) => {
    const { complaints } = await listNonconformities();
    return Response.json(
      { data: complaints },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'nonconformity:create' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createComplaint({ id: session.user.id, ipAddress, requestId }, body);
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
    await updateComplaint({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
