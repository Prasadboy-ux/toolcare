import { hasPermission, type EquipmentStatus } from '@toolcare/domain';
import { Download } from 'lucide-react';
import { DueScheduleTable } from '@/components/calibrations/due-schedule-table';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { listDueCalibrations } from '@/server/calibration-service';
import { requireActiveSession } from '@/server/page-auth';

export default async function CalibrationsDuePage() {
  const session = await requireActiveSession('calibration:read');
  const { calibrationDueWindowDays, data } = await listDueCalibrations();
  const canExport = hasPermission(session.user.role, 'equipment:export');

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Calibration schedule (${calibrationDueWindowDays}-day window)`}
        action={
          canExport ? (
            <a href="/api/v1/calibrations/due/export.csv" className={buttonClasses('secondary')}>
              <Download size={16} aria-hidden="true" />
              Export CSV
            </a>
          ) : undefined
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
      />
    </div>
  );
}
