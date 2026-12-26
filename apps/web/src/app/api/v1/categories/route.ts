import { z } from 'zod';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { createCategory, listCategories } from '@/server/master-data-service';

const createSchema = z.object({
  code: z.string().trim().min(1).max(40),
  name: z.string().trim().min(2).max(150),
  description: z.string().trim().max(255).nullable().optional(),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'category:read' },
  async ({ requestId }) => {
    const data = await listCategories();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'category:manage' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createCategory({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
