import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { createSupplier, listSuppliers } from '@/server/traceability-service';

const createSchema = z.object({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(180),
  contactEmail: z.email().max(255).nullable().optional(),
  phone: z.string().trim().max(50).nullable().optional(),
  address: z.string().trim().max(300).nullable().optional(),
  accreditationBody: z.string().trim().max(150).nullable().optional(),
  accreditationNumber: z.string().trim().max(120).nullable().optional(),
  accreditedUntil: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'supplier:read' },
  async ({ requestId }) => {
    const data = await listSuppliers();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'supplier:manage' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createSupplier({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
