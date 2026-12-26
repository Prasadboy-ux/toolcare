import { z } from 'zod';
import { EQUIPMENT_STATUSES } from '@toolcare/domain';
import { createEquipment, listEquipment } from '@/server/equipment-service';
import { defineApiRoute, parseJsonBody, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(120).optional(),
  status: z.enum(EQUIPMENT_STATUSES).optional(),
  departmentId: z.uuid().optional(),
  locationId: z.uuid().optional(),
  categoryId: z.uuid().optional(),
  restrictedOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
  sortBy: z
    .enum(['equipmentCode', 'name', 'department', 'location', 'nextDueDate', 'currentStatus'])
    .optional(),
  sortDir: z.enum(['asc', 'desc']).optional(),
});

const createSchema = z.object({
  equipmentCode: z.string().trim().min(1).max(60),
  name: z.string().trim().min(2).max(200),
  categoryId: z.uuid(),
  manufacturer: z.string().trim().min(1).max(120),
  model: z.string().trim().min(1).max(120),
  serialNumber: z.string().trim().min(1).max(120),
  departmentId: z.uuid(),
  locationId: z.uuid(),
  ownerUserId: z.uuid().nullable().optional(),
  calibrationRequired: z.boolean().default(true),
  calibrationIntervalDays: z.number().int().positive().max(3650).nullable().optional(),
  acceptanceCriteria: z.string().trim().min(1).max(2000),
  notes: z.string().trim().max(2000).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'equipment:read' },
  async ({ request, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const result = await listEquipment(query);
    return Response.json(
      {
        data: result.data,
        meta: {
          page: query.page,
          pageSize: query.pageSize,
          total: result.total,
          calibrationDueWindowDays: result.calibrationDueWindowDays,
        },
      },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'equipment:create' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createEquipment({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
