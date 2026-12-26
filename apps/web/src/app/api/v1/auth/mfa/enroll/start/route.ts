import { getDb } from '@/server/db';
import { startMfaEnrollment } from '@/server/mfa';
import { defineApiRoute } from '@/server/route-guard';

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE', 'MFA_ENROLL_REQUIRED'] },
  async ({ session, requestId }) => {
    const db = getDb();
    const enrollment = await startMfaEnrollment(db, session.user.id, session.user.email);
    return Response.json(enrollment, {
      status: 200,
      headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
    });
  },
);
