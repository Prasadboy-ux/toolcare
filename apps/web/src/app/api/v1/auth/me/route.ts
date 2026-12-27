import { defineApiRoute } from '@/server/route-guard';
import { isRecentlyReauthenticated } from '@/server/session';

export const GET = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE', 'MFA_PENDING', 'MFA_ENROLL_REQUIRED'] },
  async ({ session, requestId }) => {
    return Response.json(
      {
        state: session.state,
        recentlyReauthenticated: isRecentlyReauthenticated(session),
        user: {
          id: session.user.id,
          username: session.user.username,
          email: session.user.email,
          fullName: session.user.fullName,
          role: session.user.role,
          departmentId: session.user.departmentId,
          departmentName: session.user.departmentName,
          mfaEnabled: session.user.mfaEnabled,
          mfaEnforcedByAdmin: session.user.mfaEnforcedByAdmin,
          mfaMandatory: session.user.mfaMandatory,
          permissions: session.state === 'ACTIVE' ? session.user.permissions : [],
        },
      },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
