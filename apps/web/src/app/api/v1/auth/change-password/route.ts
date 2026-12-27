import { z } from 'zod';
import { changeOwnPassword } from '@/server/auth-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { buildSessionCookie } from '@/server/session';

const schema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
});

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE'] },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    const rotated = await changeOwnPassword({
      userId: session.user.id,
      sessionId: session.sessionId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      userAgent: request.headers.get('user-agent'),
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true },
      {
        headers: {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildSessionCookie(rotated.rawToken, rotated.maxAgeSeconds),
          'X-Request-Id': requestId,
        },
      },
    );
  },
);
