import type { Metadata } from 'next';
import { hasPermission } from '@toolcare/domain';
import { PageHeader } from '@/components/ui/page-header';
import { TraceabilityClient } from '@/components/v2/traceability-client';
import { actorScopeFromSession, equipmentScopeWhere } from '@/server/authorization';
import { getDb } from '@/server/db';
import { dateOnlyToIso } from '@/server/equipment-service';
import { requireActiveSession } from '@/server/page-auth';
import {
  listReferenceStandards,
  listSuppliers,
  listTraceabilityLinks,
} from '@/server/traceability-service';

export const metadata: Metadata = { title: 'Metrological traceability' };

export default async function TraceabilityPage() {
  const session = await requireActiveSession('traceability:read');
  const scope = actorScopeFromSession(session);
  const eqScope = equipmentScopeWhere(scope);
  const db = getDb();

  const [links, standards, suppliers, calibrations] = await Promise.all([
    listTraceabilityLinks({ scope }, db),
    listReferenceStandards(db),
    listSuppliers(db),
    db.calibrationRecord.findMany({
      where: {
        supersededBy: { is: null },
        ...(eqScope ? { equipment: eqScope } : {}),
      },
      include: { equipment: { select: { equipmentCode: true } } },
      orderBy: { performedOn: 'desc' },
      take: 150,
    }),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Metrological traceability (ISO 6.5)"
        subtitle="Establish documented unbroken chains from working instruments through calibration certificates, reference standards, and NMI/SI evidence."
      />
      <TraceabilityClient
        initialLinks={links}
        initialStandards={standards}
        providers={suppliers.map((s) => ({ id: s.id, name: s.name }))}
        calibrations={calibrations.map((c) => ({
          id: c.id,
          equipmentId: c.equipmentId,
          equipmentCode: c.equipment.equipmentCode,
          performedOn: dateOnlyToIso(c.performedOn)!,
          certificateId: c.certificateId,
          certificateNumber: c.certificateNumber,
        }))}
        canManage={hasPermission(session.user.role, 'traceability:manage')}
        canVerify={hasPermission(session.user.role, 'traceability:verify')}
      />
    </div>
  );
}
