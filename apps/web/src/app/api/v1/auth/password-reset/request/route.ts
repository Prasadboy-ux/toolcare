import { z } from 'zod';
import { requestPasswordReset } from '@/server/auth-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const schema = z.object({ email: z.email().max(255) });

// AC-AUTH-07: Always returns 202 with an identical body regardless of whether the account exists.
export const POST = defineApiRoute(
  { auth: 'public', requireCsrf: true },
  async ({ request, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    await requestPasswordReset({ email: body.email, ipAddress, requestId });
    return Response.json(
      {
        message:
          'If an active account matches that email address, a password reset link has been sent.',
      },
      { status: 202, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
