import { z } from 'zod';
import { writeAuditLog } from '@/server/audit';
import { getDb } from '@/server/db';
import { apiErrorResponse } from '@/server/http';
import { verifyUserMfaChallenge } from '@/server/mfa';
import { AppError, defineApiRoute, parseJsonBody } from '@/server/route-guard';
import {
  buildClearSessionCookie,
  buildSessionCookie,
  revokeSession,
  rotateSession,
} from '@/server/session';

const schema = z.object({ code: z.string().trim().min(6).max(16) });

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['MFA_PENDING'] },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    const db = getDb();

    let result: { ok: true; method: 'TOTP' | 'RECOVERY_CODE' } | { ok: false };
    try {
      result = await verifyUserMfaChallenge(db, {
        userId: session.user.id,
        userEmail: session.user.email,
        code: body.code,
        ipAddress,
        requestId,
      });
    } catch (error) {
      if (error instanceof AppError && error.code === 'RATE_LIMITED') {
        // Terminate the MFA_PENDING session after repeated invalid MFA verification attempts.
        await db.$transaction(async (tx) => {
          await revokeSession(tx, session.sessionId);
          await writeAuditLog(tx, {
            actorUserId: session.user.id,
            action: 'MFA_RATE_LIMITED_SESSION_REVOKED',
            entityType: 'user',
            entityId: session.user.id,
            ipAddress,
            requestId,
          });
        });
        return new Response(
          JSON.stringify({
            error: {
              code: 'RATE_LIMITED',
              message: 'Too many invalid verification attempts. Please sign in again.',
              requestId,
            },
          }),
          {
            status: 429,
            headers: {
              'Content-Type': 'application/json',
              'Cache-Control': 'no-store',
              'Set-Cookie': buildClearSessionCookie(),
              'X-Request-Id': requestId,
            },
          },
        );
      }
      throw error;
    }

    if (!result.ok) {
      return apiErrorResponse('INVALID_CREDENTIALS', requestId);
    }

    const now = new Date();
    const rotated = await db.$transaction(async (tx) => {
      const next = await rotateSession(tx, session.sessionId, {
        userId: session.user.id,
        state: 'ACTIVE',
        ipAddress,
        userAgent: request.headers.get('user-agent'),
        now,
        reauthenticatedAt: null,
      });
      await writeAuditLog(tx, {
        actorUserId: session.user.id,
        action: 'LOGIN_SUCCESS',
        entityType: 'user',
        entityId: session.user.id,
        ipAddress,
        requestId,
        summary: { mfaMethod: result.method },
      });
      return next;
    });

    return Response.json(
      { ok: true, state: 'ACTIVE', redirectTo: '/dashboard' },
      {
        status: 200,
        headers: {
          'Cache-Control': 'no-store',
          'Set-Cookie': buildSessionCookie(rotated.rawToken, rotated.maxAgeSeconds),
          'X-Request-Id': requestId,
        },
      },
    );
  },
);
