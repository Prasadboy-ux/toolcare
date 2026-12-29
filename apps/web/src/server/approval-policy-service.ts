import type { Prisma, PrismaClient } from '@toolcare/db';
import { getDb } from './db';
import { AppError } from './route-guard';

/**
 * F-016 / F-025: configurable laboratory approval policies (ISO/IEC 17025 6.2 & 7.2).
 * Role permissions are enforced by route-guard; these additional checks apply when the
 * laboratory enables competency authorization or MFA requirements in company_settings.
 */

type ApprovalActivity = 'TECHNICAL_REVIEW' | 'APPROVAL' | 'RELEASE' | 'CERTIFICATE_APPROVAL';

const COMPETENCY_KEYWORDS: Record<ApprovalActivity, readonly string[]> = {
  TECHNICAL_REVIEW: ['technical review', 'calibration review', 'calibration', 'metrology'],
  APPROVAL: ['approval', 'approved signatory', 'calibration', 'metrology'],
  RELEASE: ['release', 'calibration', 'metrology'],
  CERTIFICATE_APPROVAL: ['certificate approval', 'approved signatory', 'calibration', 'metrology'],
};

export async function assertApprovalPolicy(
  actorUserId: string,
  activity: ApprovalActivity,
  db: PrismaClient | Prisma.TransactionClient = getDb(),
): Promise<void> {
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  if (!settings) return;

  if (settings.requireMfaForApproval) {
    const user = await db.user.findUnique({
      where: { id: actorUserId },
      select: { mfaEnabled: true, status: true, deletedAt: true },
    });
    if (!user || user.status !== 'ACTIVE' || user.deletedAt || !user.mfaEnabled) {
      throw new AppError('FORBIDDEN', [{ field: 'mfa', issue: 'mfa_required_for_approval_role' }]);
    }
  }

  if (settings.requireCompetencyForApproval) {
    const today = new Date().toISOString().slice(0, 10);
    const competencies = await db.personnelCompetency.findMany({
      where: {
        userId: actorUserId,
        isAuthorized: true,
        revokedAt: null,
        OR: [{ expiresOn: null }, { expiresOn: { gte: new Date(`${today}T00:00:00.000Z`) } }],
      },
      select: { activityScope: true, assessmentOutcome: true },
    });
    const accepted = COMPETENCY_KEYWORDS[activity];
    const authorized = competencies.some((c) => {
      if (c.assessmentOutcome.toUpperCase() === 'FAILED') return false;
      const scope = c.activityScope.trim().toLowerCase();
      return accepted.some((keyword) => scope === keyword || scope.includes(keyword));
    });
    if (!authorized) {
      throw new AppError('FORBIDDEN', [
        {
          field: 'competency',
          issue: `no_active_authorized_competency_for_${activity.toLowerCase()}`,
        },
      ]);
    }
  }
}
