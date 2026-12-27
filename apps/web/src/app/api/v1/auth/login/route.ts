import { z } from 'zod';
import { loginWithCredentials } from '@/server/auth-service';
import { apiErrorResponse } from '@/server/http';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { buildSessionCookie } from '@/server/session';

const loginSchema = z.object({
  identifier: z.string().trim().min(1).max(255),
  password: z.string().min(1).max(256),
});

export const POST = defineApiRoute(
  { auth: 'public', requireCsrf: true },
  async ({ request, requestId, ipAddress }) => {
    const body = await parseJsonBody(request, loginSchema);
    const result = await loginWithCredentials({
      identifier: body.identifier,
      password: body.password,
      ipAddress,
      userAgent: request.headers.get('user-agent'),
      requestId,
    });

    if (!result.ok) {
      return apiErrorResponse(
        result.code === 'RATE_LIMITED' ? 'RATE_LIMITED' : 'INVALID_CREDENTIALS',
        requestId,
      );
    }

    return Response.json(
      {
        state: result.state,
        redirectTo: result.state === 'ACTIVE' ? '/dashboard' : '/mfa',
      },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildSessionCookie(result.rawToken, result.maxAgeSeconds),
          'X-Request-Id': requestId,
        },
      },
    );
  },
);
