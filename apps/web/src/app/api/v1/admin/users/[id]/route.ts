import { z } from 'zod';
import { ROLES, isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { isRecentlyReauthenticated } from '@/server/session';
import { getUserById, softDeleteUserAccount, updateUserAccount } from '@/server/users-service';

const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(150).optional(),
  departmentId: z.uuid().nullable().optional(),
  role: z.enum(ROLES).optional(),
});

export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'user:read' },
  async ({ params, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const user = await getUserById(params.id);
    return Response.json(
      { data: user },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const PATCH = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'user:update' },
  async ({ request, params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const body = await parseJsonBody(request, updateSchema);
    const user = await updateUserAccount(
      {
        id: session.user.id,
        role: session.user.role,
        ipAddress,
        requestId,
        recentlyReauthenticated: isRecentlyReauthenticated(session),
      },
      params.id,
      body,
    );
    return Response.json(
      { data: user },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const DELETE = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'user:delete', requireReauth: true },
  async ({ params, session, ipAddress, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const user = await softDeleteUserAccount(
      { id: session.user.id, role: session.user.role, ipAddress, requestId },
      params.id,
    );
    return Response.json(
      { data: user },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
