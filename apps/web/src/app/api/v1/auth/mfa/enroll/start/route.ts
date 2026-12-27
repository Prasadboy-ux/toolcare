import { getDb } from '@/server/db';
import { startMfaEnrollment } from '@/server/mfa';
import { AppError, defineApiRoute } from '@/server/route-guard';
import { isRecentlyReauthenticated } from '@/server/session';

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE', 'MFA_ENROLL_REQUIRED'] },
  async ({ session, ipAddress, requestId }) => {
    if (session.user.mfaEnabled) {
      throw new AppError('CONFLICT', [{ field: 'mfa', issue: 'mfa_already_enabled' }]);
    }
    if (session.state === 'ACTIVE' && !isRecentlyReauthenticated(session)) {
      throw new AppError('REAUTH_REQUIRED');
    }
    const db = getDb();
    const enrollment = await startMfaEnrollment(db, session.user.id, session.user.email, {
      ipAddress,
      requestId,
    });
    return Response.json(enrollment, {
      status: 200,
      headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId },
    });
  },
);
