import { getDepartmentSummary } from '@/server/dashboard-service';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  { auth: 'session', permission: 'dashboard:read' },
  async ({ requestId }) => {
    const data = await getDepartmentSummary();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
