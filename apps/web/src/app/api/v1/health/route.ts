import { getDb } from '@/server/db';
import { getLogger } from '@/server/logger';
import { defineApiRoute } from '@/server/route-guard';

export const dynamic = 'force-dynamic';

/**
 * Public uptime check (API_SPECIFICATION section 14). Returns only a status: no version,
 * no configuration, no error detail. When the database is unreachable it answers 503 so a
 * monitor never sees a stale "ok" (ARCHITECTURE section 8).
 */
export const GET = defineApiRoute({ auth: 'public' }, async ({ requestId }) => {
  const headers = { 'Cache-Control': 'no-store', 'X-Request-Id': requestId };
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({ status: 'ok' }, { status: 200, headers });
  } catch (error) {
    getLogger().error(
      {
        requestId,
        err: error instanceof Error ? error.name : 'unknown',
      },
      'health check: database unavailable',
    );
    return Response.json({ status: 'unavailable' }, { status: 503, headers });
  }
});
