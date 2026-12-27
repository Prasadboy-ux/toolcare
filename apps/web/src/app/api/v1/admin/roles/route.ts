import { getRolePermissionOverview } from '@/server/admin-security-service';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  { auth: 'session', permission: 'user:read' },
  async ({ requestId }) => {
    const data = await getRolePermissionOverview();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
