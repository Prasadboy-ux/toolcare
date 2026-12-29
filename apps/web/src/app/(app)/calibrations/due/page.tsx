import { hasPermission, type EquipmentStatus } from '@toolcare/domain';
import { Download, Workflow } from 'lucide-react';
import Link from 'next/link';
import { DueScheduleTable } from '@/components/calibrations/due-schedule-table';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { actorScopeFromSession } from '@/server/authorization';
import { listDueCalibrations } from '@/server/calibration-service';
import { requireActiveSession } from '@/server/page-auth';
import { listSuppliers } from '@/server/traceability-service';

export default async function CalibrationsDuePage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const session = await requireActiveSession('calibration:read');
  const query = await searchParams;
  const parsedDays = query.days ? Number(query.days) : undefined;
  const overrideDays =
    parsedDays && Number.isInteger(parsedDays) && parsedDays >= 1 && parsedDays <= 365
      ? parsedDays
      : undefined;

  const [{ calibrationDueWindowDays, data }, suppliers] = await Promise.all([
    listDueCalibrations({ days: overrideDays, scope: actorScopeFromSession(session) }),
    listSuppliers(),
  ]);

  const canExport = hasPermission(session.user.role, 'equipment:export');
  const canSchedule = hasPermission(session.user.role, 'calibration:schedule');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Calibration schedule (${calibrationDueWindowDays}-day window)`}
        subtitle="Filter due instruments by department or forecast window, switch between schedule table and monthly timeline, and launch bulk calibration requests."
        action={
          <div className="flex flex-wrap items-center gap-2">
            {canSchedule ? (
              <Link href="/calibrations/workflow" className={buttonClasses('secondary')}>
                <Workflow size={16} aria-hidden="true" />
                Workflow queue
              </Link>
            ) : null}
            {canExport ? (
              <a href="/api/v1/calibrations/due/export.csv" className={buttonClasses('secondary')}>
                <Download size={16} aria-hidden="true" />
                Export CSV
              </a>
            ) : null}
          </div>
        }
      />
      <DueScheduleTable
        rows={data.map((d) => ({
          id: d.id,
          equipmentCode: d.equipmentCode,
          name: d.name,
          departmentName: d.departmentName,
          nextDueDate: d.nextDueDate,
          currentStatus: d.currentStatus as EquipmentStatus,
          restrictedUse: d.restrictedUse,
        }))}
        dueWindowDays={calibrationDueWindowDays}
        activeFilterDays={overrideDays ?? null}
        canSchedule={canSchedule}
        providers={suppliers.map((s) => ({
          id: s.id,
          name: s.name,
          qualificationStatus: s.qualificationStatus,
        }))}
      />
    </div>
  );
}
