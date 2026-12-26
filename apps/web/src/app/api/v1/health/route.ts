import { getDb } from '@/server/db';
import { getLogger } from '@/server/logger';
import { requestIdFrom } from '@/server/http';

export const dynamic = 'force-dynamic';

/**
 * Public uptime check (API_SPECIFICATION section 14). Returns only a status: no version,
 * no configuration, no error detail. When the database is unreachable it answers 503 so a
 * monitor never sees a stale "ok" (ARCHITECTURE section 8).
 */
export async function GET(request: Request): Promise<Response> {
  const headers = { 'Cache-Control': 'no-store' };
  try {
    await getDb().$queryRaw`SELECT 1`;
    return Response.json({ status: 'ok' }, { status: 200, headers });
  } catch (error) {
    getLogger().error(
      {
        requestId: requestIdFrom(request.headers),
        err: error instanceof Error ? error.name : 'unknown',
      },
      'health check: database unavailable',
    );
    return Response.json({ status: 'unavailable' }, { status: 503, headers });
  }
}
