import { hasPermission } from '@toolcare/domain';
import { ComplianceClient } from '@/components/compliance/compliance-client';
import { PageHeader } from '@/components/ui/page-header';
import {
  getLaboratoryProfile,
  listComplianceRequirements,
  listImpartialityAndConfidentiality,
} from '@/server/compliance-service';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';

export default async function CompliancePage() {
  const session = await requireActiveSession('compliance:read');
  const db = getDb();

  const [requirements, impartiality, lab, departments, users] = await Promise.all([
    listComplianceRequirements(db),
    listImpartialityAndConfidentiality(db),
    getLaboratoryProfile(db),
    db.department.findMany({
      where: { deletedAt: null },
      select: { id: true, name: true },
      orderBy: { name: 'asc' },
    }),
    db.user.findMany({
      where: { deletedAt: null },
      select: { id: true, fullName: true },
      orderBy: { fullName: 'asc' },
      take: 200,
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="ISO/IEC 17025:2017 compliance register"
        subtitle="Track clause-by-clause requirements, supporting SOPs, evidence artifacts, impartiality & confidentiality acknowledgments, and laboratory scope verification."
      />
      <ComplianceClient
        initialRequirements={requirements}
        initialImpartiality={impartiality}
        initialLab={lab}
        departments={departments}
        users={users}
        canUpdate={hasPermission(session.user.role, 'compliance:update')}
        canVerify={hasPermission(session.user.role, 'compliance:verify')}
        timeZone={getEnv().APP_TIME_ZONE}
      />
    </div>
  );
}
