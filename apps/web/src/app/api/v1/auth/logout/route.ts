import { logoutSession } from '@/server/auth-service';
import { defineApiRoute } from '@/server/route-guard';
import { buildClearSessionCookie } from '@/server/session';

// Allowed in every session state so pending/enroll-required MFA users can always sign out (C-13).
export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE', 'MFA_PENDING', 'MFA_ENROLL_REQUIRED'] },
  async ({ session, ipAddress, requestId }) => {
    await logoutSession({
      sessionId: session.sessionId,
      userId: session.user.id,
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true },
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
