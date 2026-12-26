import { z } from 'zod';
import { writeAuditLog } from '@/server/audit';
import { getDb } from '@/server/db';
import { apiErrorResponse } from '@/server/http';
import { confirmMfaEnrollment } from '@/server/mfa';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { buildSessionCookie, rotateSession } from '@/server/session';

const schema = z.object({ code: z.string().trim().min(6).max(16) });

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE', 'MFA_ENROLL_REQUIRED'] },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, schema);
    const db = getDb();
    const result = await confirmMfaEnrollment(db, {
      userId: session.user.id,
      userEmail: session.user.email,
      code: body.code,
      ipAddress,
      requestId,
    });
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
        summary: { stage: 'MFA_ENROLLED' },
      });
      return next;
    });

    return Response.json(
      { ok: true, state: 'ACTIVE', recoveryCodes: result.recoveryCodes },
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
