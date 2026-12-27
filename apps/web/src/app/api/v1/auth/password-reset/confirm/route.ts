import { z } from 'zod';
import { confirmPasswordReset } from '@/server/auth-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({
  token: z.string().min(16).max(256),
  password: z.string().min(1).max(256),
});

export const POST = defineApiRoute(
  { auth: 'public', requireCsrf: true },
  async ({ request, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    await confirmPasswordReset({
      token: body.token,
      newPassword: body.password,
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true },
      { status: 200, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
