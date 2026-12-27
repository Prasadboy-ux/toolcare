import { getDb } from '@/server/db';
import { regenerateMfaRecoveryCodes } from '@/server/mfa';
import { defineApiRoute } from '@/server/route-guard';

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE'], requireReauth: true },
  async ({ session, ipAddress, requestId }) => {
    const db = getDb();
    const recoveryCodes = await regenerateMfaRecoveryCodes(db, {
      userId: session.user.id,
      ipAddress,
      requestId,
    });
    return Response.json(
      { ok: true, recoveryCodes },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
