import { formatCalendarDate, hasPermission, type EquipmentStatus } from '@toolcare/domain';
import { Download } from 'lucide-react';
import Link from 'next/link';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { StatusBadge } from '@/components/ui/status-badge';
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

      <div
        role="region"
        aria-label="Calibration schedule table"
        tabIndex={0}
        className="border-border shadow-card overflow-x-auto rounded-(--radius-card) border bg-white"
      >
        <table className="w-full text-left text-sm">
          <thead className="border-border bg-bg text-muted border-b text-xs uppercase">
            <tr>
              <th className="px-4 py-3 font-medium">Code</th>
              <th className="px-4 py-3 font-medium">Instrument</th>
              <th className="px-4 py-3 font-medium">Department</th>
              <th className="px-4 py-3 font-medium">Due date</th>
              <th className="px-4 py-3 font-medium">Status</th>
            </tr>
          </thead>
          <tbody className="divide-border divide-y">
            {data.length === 0 ? (
              <tr>
                <td colSpan={5} className="text-muted px-4 py-8 text-center">
                  No instruments are overdue or due within the next {calibrationDueWindowDays} days.
                </td>
              </tr>
            ) : (
              data.map((item) => (
                <tr key={item.id}>
                  <td className="px-4 py-3 font-mono text-xs font-semibold">
                    <Link
                      href={`/equipment/${item.id}`}
                      className="text-royal-strong hover:underline"
                    >
                      {item.equipmentCode}
                    </Link>
                  </td>
                  <td className="text-navy px-4 py-3 font-medium">{item.name}</td>
                  <td className="text-muted px-4 py-3">{item.departmentName}</td>
                  <td className="text-navy px-4 py-3 whitespace-nowrap">
                    {formatCalendarDate(item.nextDueDate)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge
                      status={item.currentStatus as EquipmentStatus}
                      restricted={item.restrictedUse}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
