import { listActiveSessions } from '@/server/admin-security-service';
import { PRIVILEGED_ADMIN_LIMIT_PER_MIN } from '@/server/rate-limit';
import { defineApiRoute } from '@/server/route-guard';

export const GET = defineApiRoute(
  {
    auth: 'session',
    permission: 'security:manage_sessions',
    rateLimit: { limit: PRIVILEGED_ADMIN_LIMIT_PER_MIN, windowMs: 60_000, keyPrefix: 'adm-sess' },
  },
  async ({ session, requestId }) => {
    const data = await listActiveSessions(session.sessionId);
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
