import { z } from 'zod';
import { changeOwnPassword } from '@/server/auth-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  currentPassword: z.string().min(1).max(256),
  newPassword: z.string().min(1).max(256),
});

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE'] },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    await changeOwnPassword({
      userId: session.user.id,
      sessionId: session.sessionId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword,
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
