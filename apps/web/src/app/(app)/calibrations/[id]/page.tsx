import { formatCalendarDate, hasPermission, isUuid, todayInTimeZone } from '@toolcare/domain';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { CalibrationFormClient } from '@/components/calibrations/calibration-form-client';
import { CalibrationObservationsPanel } from '@/components/calibrations/calibration-observations-panel';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { getCalibrationById } from '@/server/calibration-service';
import { listMeasurementObservations } from '@/server/calibration-workflow-service';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';
import { AppError } from '@/server/route-guard';

export default async function CalibrationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session = await requireActiveSession('calibration:read');
  const { id } = await params;
  if (!isUuid(id)) notFound();

  let record;
  try {
    record = await getCalibrationById(id);
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    throw error;
  }

  const canCorrect =
    hasPermission(session.user.role, 'calibration:correct') && !record.supersededByRecordId;
  const canRecordObs = hasPermission(session.user.role, 'calibration:record');
  const [certs, observations] = await Promise.all([
    canCorrect
      ? getDb().certificate.findMany({
          where: {
            deletedAt: null,
            OR: [{ equipmentId: record.equipmentId }, { equipmentId: null }],
          },
          select: { id: true, originalFilename: true },
          orderBy: { uploadedAt: 'desc' },
          take: 50,
        })
      : Promise.resolve([]),
    listMeasurementObservations(id),
  ]);

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title={`Calibration record — ${record.equipmentCode}`}
        action={
          <Link href={`/equipment/${record.equipmentId}`} className={buttonClasses('secondary')}>
            Back to equipment
          </Link>
        }
      />

      {record.supersededByRecordId ? (
        <div className="bg-status-due-bg text-status-due rounded-lg p-3 text-sm font-medium">
          This record has been superseded by a newer correction:{' '}
          <Link href={`/calibrations/${record.supersededByRecordId}`} className="underline">
            View superseding record
          </Link>
        </div>
      ) : null}

      <div className="border-border shadow-card grid max-w-3xl gap-4 rounded-(--radius-card) border bg-white p-6 text-sm sm:grid-cols-2">
        <div>
          <span className="text-muted block">Result</span>
          <span className="text-navy font-semibold">{record.result.replace(/_/g, ' ')}</span>
        </div>
        <div>
          <span className="text-muted block">Performed on</span>
          <span className="text-navy font-medium">{formatCalendarDate(record.performedOn)}</span>
        </div>
        <div>
          <span className="text-muted block">Next due date</span>
          <span className="text-navy font-medium">
            {record.nextDueDate ? formatCalendarDate(record.nextDueDate) : '—'}
          </span>
        </div>
        <div>
          <span className="text-muted block">Performed by</span>
          <span className="text-navy font-medium">
            {record.performedByName} ({record.performedByType})
          </span>
        </div>
        <div>
          <span className="text-muted block">Recorded by</span>
          <span className="text-navy font-medium">{record.recordedByName}</span>
        </div>
        <div>
          <span className="text-muted block">Certificate</span>
          {record.certificateId ? (
            record.certificateWithdrawn ? (
              <span className="text-status-due font-medium">Certificate withdrawn</span>
            ) : (
              <a
                href={`/api/v1/certificates/${record.certificateId}/download`}
                className="text-royal-strong font-medium hover:underline"
              >
                {record.certificateFilename}
              </a>
            )
          ) : (
            <span className="text-muted">None</span>
          )}
        </div>
        {record.restrictionDescription ? (
          <div className="sm:col-span-2">
            <span className="text-muted block">Restriction description</span>
            <p className="text-status-due mt-1 font-medium">{record.restrictionDescription}</p>
          </div>
        ) : null}
        {record.investigationId && hasPermission(session.user.role, 'investigation:read') ? (
          <div className="sm:col-span-2">
            <Link
              href={`/investigations/${record.investigationId}`}
              className="text-royal-strong font-medium hover:underline"
            >
              Open linked investigation ({record.investigationStatus})
            </Link>
          </div>
        ) : null}
      </div>

      <CalibrationObservationsPanel
        calibrationRecordId={record.id}
        initialRows={observations}
        canRecord={canRecordObs}
      />

      {canCorrect ? (
        <div className="flex flex-col gap-3">
          <h2 className="text-navy text-lg font-semibold">Correct by supersession</h2>
          <p className="text-muted text-sm">
            Calibration records are append-only. Submitting a correction preserves this original
            record unchanged and links the new record to it.
          </p>
          <CalibrationFormClient
            mode="supersede"
            equipmentId={record.equipmentId}
            equipmentCode={record.equipmentCode}
            equipmentName={record.equipmentName}
            supersedeRecordId={record.id}
            defaultDate={todayInTimeZone(new Date(), getEnv().APP_TIME_ZONE)}
            certificates={certs}
          />
        </div>
      ) : null}
    </div>
  );
}
