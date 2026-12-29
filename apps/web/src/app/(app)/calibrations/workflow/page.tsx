import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { CalibrationWorkflowClient } from '@/components/v2/calibration-workflow-client';
import {
  listCalibrationRequests,
  listIntermediateChecks,
} from '@/server/calibration-workflow-service';
import { actorScopeFromSession, equipmentScopeWhere } from '@/server/authorization';
import { getDb } from '@/server/db';
import { requireActiveSession } from '@/server/page-auth';
import { listReferenceStandards, listSuppliers } from '@/server/traceability-service';

export const metadata: Metadata = { title: 'Calibration management workflow' };

export default async function CalibrationWorkflowPage() {
  const session = await requireActiveSession('calibration:read');
  const scope = actorScopeFromSession(session);
  const eqScope = equipmentScopeWhere(scope);
  const db = getDb();

  const [requests, checks, equipments, providers, standards] = await Promise.all([
    listCalibrationRequests({ db, scope }),
    listIntermediateChecks({ scope }, db),
    db.equipment.findMany({
      where: { deletedAt: null, ...(eqScope ? eqScope : {}) },
      select: { id: true, equipmentCode: true, name: true },
      orderBy: { equipmentCode: 'asc' },
      take: 200,
    }),
    listSuppliers(db),
    listReferenceStandards(db),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Calibration management &amp; 12-stage workflow"
        subtitle="Manage outsourced and internal calibration lifecycles (Clauses 7.1–7.4) alongside intermediate verification checks (Clause 7.7)."
      />
      <CalibrationWorkflowClient
        initialRequests={requests}
        initialChecks={checks}
        equipments={equipments}
        providers={providers.map((p) => ({
          id: p.id,
          name: p.name,
          qualificationStatus: p.qualificationStatus,
        }))}
        standards={standards.map((s) => ({
          id: s.id,
          standardCode: s.standardCode,
          name: s.name,
        }))}
        canSchedule={hasPermission(session.user.role, 'calibration:schedule')}
        canRecord={hasPermission(session.user.role, 'calibration:record')}
      />
    </div>
  );
}
