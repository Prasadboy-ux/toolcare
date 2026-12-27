import { writeAuditLog } from '@/server/audit';
import { getDb } from '@/server/db';
import { AppError, defineApiRoute } from '@/server/route-guard';

export const POST = defineApiRoute(
  { auth: 'session', allowedStates: ['ACTIVE'], requireReauth: true },
  async ({ session, ipAddress, requestId }) => {
    if (session.user.mfaMandatory) {
      throw new AppError('CONFLICT', [{ field: 'mfa', issue: 'mandatory_for_role' }]);
    }
    const db = getDb();
    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: session.user.id },
        data: {
          mfaEnabled: false,
          mfaSecretEncrypted: null,
          mfaPendingSecretEncrypted: null,
        },
      });
      await tx.mfaRecoveryCode.updateMany({
        where: { userId: session.user.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      await writeAuditLog(tx, {
        actorUserId: session.user.id,
        action: 'MFA_DISABLED',
        entityType: 'user',
        entityId: session.user.id,
        ipAddress,
        requestId,
      });
    });
    return Response.json(
      { ok: true },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
