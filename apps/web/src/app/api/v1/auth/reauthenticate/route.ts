import { z } from 'zod';
import { reauthenticateSession } from '@/server/auth-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({ password: z.string().min(1).max(256) });

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE'] },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    await reauthenticateSession({
      sessionId: session.sessionId,
      userId: session.user.id,
      password: body.password,
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
