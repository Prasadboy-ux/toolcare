import { hasPermission } from '@toolcare/domain';
import { actorScopeFromSession } from '@/server/authorization';
import { getDashboardSummary } from '@/server/dashboard-service';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  { auth: 'session', permission: 'dashboard:read' },
  async ({ session, requestId }) => {
    const data = await getDashboardSummary({
      includeAdminMetrics: hasPermission(session.user.role, 'audit:read'),
      scope: actorScopeFromSession(session),
    });
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
