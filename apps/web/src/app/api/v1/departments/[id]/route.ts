import { z } from 'zod';
import { isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import {
  getDepartmentById,
  softDeleteDepartment,
  updateDepartment,
} from '@/server/master-data-service';

const updateSchema = z.object({
  code: z.string().trim().min(1).max(40).optional(),
  name: z.string().trim().min(2).max(150).optional(),
  headUserId: z.uuid().nullable().optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'department:read' },
  async ({ params, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const data = await getDepartmentById(params.id);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'department:manage' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, updateSchema);
    const data = await updateDepartment(
      { id: session.user.id, ipAddress, requestId },
      params.id,
      body,
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const DELETE = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'department:manage' },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    await softDeleteDepartment({ id: session.user.id, ipAddress, requestId }, params.id);
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
