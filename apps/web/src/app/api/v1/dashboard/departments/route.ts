import { actorScopeFromSession } from '@/server/authorization';
import { getDepartmentSummary } from '@/server/dashboard-service';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  { auth: 'session', permission: 'dashboard:read' },
  async ({ session, requestId }) => {
    const data = await getDepartmentSummary(undefined, undefined, actorScopeFromSession(session));
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
