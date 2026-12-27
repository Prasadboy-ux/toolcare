import { z } from 'zod';
import { getAdminSecurityOverview } from '@/server/admin-security-service';
import { PRIVILEGED_ADMIN_LIMIT_PER_MIN } from '@/server/rate-limit';
import { defineApiRoute, parseSearchParams } from '@/server/route-guard';

const querySchema = z.object({
  action: z.string().trim().max(80).optional(),
  failedOnly: z
    .enum(['true', 'false'])
    .transform((v) => v === 'true')
    .optional(),
});

export const GET = defineApiRoute(
  {
    auth: 'session',
    permission: 'security:read',
    rateLimit: { limit: PRIVILEGED_ADMIN_LIMIT_PER_MIN, windowMs: 60_000, keyPrefix: 'adm-sec' },
  },
  async ({ request, session, ipAddress, requestId }) => {
    const query = parseSearchParams(new URL(request.url), querySchema);
    const data = await getAdminSecurityOverview(
      { id: session.user.id, ipAddress, requestId },
      { actionFilter: query.action, failedOnly: query.failedOnly },
    );
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
