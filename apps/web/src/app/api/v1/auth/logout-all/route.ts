import { logoutAllSessions } from '@/server/auth-service';
import { defineApiRoute } from '@/server/route-guard';
import { buildClearSessionCookie } from '@/server/session';

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE'] },
  async ({ session, ipAddress, requestId }) => {
    const revokedCount = await logoutAllSessions({
      userId: session.user.id,
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true, revokedCount },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildClearSessionCookie(),
          'X-Request-Id': requestId,
        },
      },
    );
  },
);
