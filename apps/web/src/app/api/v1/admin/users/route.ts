import { z } from 'zod';
import { ROLES } from '@toolcare/domain';
import { defineApiRoute, parseJsonBody, parseSearchParams } from '@/server/route-guard';
import { createUserAccount, listUsers } from '@/server/users-service';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
  search: z.string().trim().max(150).optional(),
  status: z.enum(['PENDING', 'ACTIVE', 'SUSPENDED', 'DEACTIVATED']).optional(),
  role: z.enum(ROLES).optional(),
  departmentId: z.uuid().optional(),
});

const createUserSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(50)
    .regex(/^[a-zA-Z0-9._-]+$/),
  email: z.email().max(255),
  fullName: z.string().trim().min(2).max(150),
  role: z.enum(ROLES),
  departmentId: z.uuid().nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'user:read' },
  async ({ request, requestId }) => {
    const query = parseSearchParams(new URL(request.url), listQuerySchema);
    const { data, total } = await listUsers(query);
    return Response.json(
      { data, meta: { page: query.page, pageSize: query.pageSize, total } },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'user:create' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createUserSchema);
    const { user } = await createUserAccount(
      { id: session.user.id, role: session.user.role, ipAddress, requestId },
      body,
    );
    return Response.json(
      { data: user },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
