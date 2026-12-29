import { formatCalendarDate, hasPermission, isUuid, todayInTimeZone } from '@toolcare/domain';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { CalibrationFormClient } from '@/components/calibrations/calibration-form-client';
import { CalibrationObservationsPanel } from '@/components/calibrations/calibration-observations-panel';
import { CertificateLifecyclePanel } from '@/components/calibrations/certificate-lifecycle-panel';
import {
  ConformityPanelClient,
  type ConformityRow,
} from '@/components/calibrations/conformity-panel-client';
import { buttonClasses } from '@/components/ui/button';
import { PageHeader } from '@/components/ui/page-header';
import { actorScopeFromSession } from '@/server/authorization';
import { getCalibrationById } from '@/server/calibration-service';
import { listMeasurementObservations } from '@/server/calibration-workflow-service';
import { listGeneratedCertificates } from '@/server/certificate-generation-service';
import { listConformityEvaluations } from '@/server/conformity-service';
import { getDb } from '@/server/db';
import { getEnv } from '@/server/env';
import { requireActiveSession } from '@/server/page-auth';
import { AppError } from '@/server/route-guard';

const TRACEABILITY_BADGE: Record<string, string> = {
  VERIFIED: 'bg-status-available-bg text-status-available',
  WARNING: 'bg-status-due-bg text-status-due',
  PENDING: 'bg-status-due-bg text-status-due',
  MISSING: 'bg-status-overdue-bg text-status-overdue',
  INVALID: 'bg-status-overdue-bg text-status-overdue',
};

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
    record = await getCalibrationById(id, undefined, actorScopeFromSession(session));
  } catch (error) {
    if (error instanceof AppError && error.code === 'NOT_FOUND') notFound();
    if (error instanceof AppError && error.code === 'FORBIDDEN') redirect('/403');
    throw error;
  }

  const canCorrect =
    hasPermission(session.user.role, 'calibration:correct') && !record.supersededByRecordId;
  const canRecordObs = hasPermission(session.user.role, 'calibration:record');
  const canEvaluateConformity =
    hasPermission(session.user.role, 'calibration:record') &&
    hasPermission(session.user.role, 'calibration:correct') &&
    !record.supersededByRecordId;
  const canDraftCertificate =
    hasPermission(session.user.role, 'certificate:upload') && !record.supersededByRecordId;

  const [certs, observations, conformity, generatedCertificates, traceabilityLinks, requestRow] =
    await Promise.all([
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
      listConformityEvaluations(id),
      listGeneratedCertificates({ calibrationRecordId: id }),
      getDb().traceabilityLink.findMany({
        where: { calibrationRecordId: id },
        select: {
          id: true,
          verificationStatus: true,
          verificationWarnings: true,
          verifiedAt: true,
          provider: { select: { name: true, accreditationNumber: true } },
          referenceStandard: { select: { standardCode: true, nmiTraceabilityRef: true } },
        },
      }),
      record.calibrationRequestId
        ? getDb().calibrationRequest.findUnique({
            where: { id: record.calibrationRequestId },
            select: { currentStage: true, stageHistory: true },
          })
        : Promise.resolve(null),
    ]);

  const traceabilityStatus =
    traceabilityLinks.length === 0
      ? 'MISSING'
      : traceabilityLinks.reduce((worst, link) => {
          const severity: Record<string, number> = {
            INVALID: 5,
            MISSING: 4,
            WARNING: 3,
            PENDING: 2,
            VERIFIED: 1,
          };
          return (severity[link.verificationStatus] ?? 2) > (severity[worst] ?? 2)
            ? link.verificationStatus
            : worst;
        }, 'VERIFIED');
  const gateSnapshots = Array.isArray(requestRow?.stageHistory)
    ? (
        requestRow.stageHistory as {
          stage?: string;
          traceabilitySnapshot?: {
            status?: string;
            issues?: readonly { code?: string; message?: string }[];
          };
        }[]
      )
        .filter((h) => h.traceabilitySnapshot)
        .slice(-3)
    : [];
  const traceabilityIssues = traceabilityLinks.flatMap((l) =>
    Array.isArray(l.verificationWarnings)
      ? (l.verificationWarnings as { code?: string; message?: string }[]).map((w) => ({
          code: w.code ?? 'UNKNOWN',
          message: w.message ?? '',
        }))
      : [],
  );
  const conformityRows: ConformityRow[] = conformity.map((c) => ({
    id: c.id,
    decisionRule: c.decisionRule,
    measuredValue: c.measuredValue,
    unit: c.unit,
    lowerLimit: c.lowerLimit,
    upperLimit: c.upperLimit,
    expandedUncertainty: c.expandedUncertainty,
    acceptanceLowerLimit: c.acceptanceLowerLimit,
    acceptanceUpperLimit: c.acceptanceUpperLimit,
    outcome: c.outcome,
    statement: c.statement,
    rationale: c.rationale,
    evaluatedByName: c.evaluatedByName,
    evaluatedAt: c.evaluatedAt,
  }));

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

      {record.result === 'CONDITIONAL_RESTRICTED_USE' || record.result === 'FAIL' ? (
        <div className="bg-status-overdue-bg text-status-overdue rounded-lg p-3 text-sm font-medium">
          {record.result === 'FAIL'
            ? 'FAIL — instrument is Out of Service pending investigation and QA release.'
            : 'CONDITIONAL (RESTRICTED USE) — restriction applies wherever this instrument appears.'}
        </div>
      ) : null}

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
        <div>
          <span className="text-muted block">Certificate number</span>
          <span className="text-navy font-mono font-medium">{record.certificateNumber ?? '—'}</span>
        </div>
        <div>
          <span className="text-muted block">Environmental conditions</span>
          <span className="text-navy font-medium">
            {record.temperatureC !== null ? `${record.temperatureC} °C` : '—'} /{' '}
            {record.humidityPct !== null ? `${record.humidityPct}% RH` : '—'}
          </span>
        </div>
        <div className="sm:col-span-2">
          <span className="text-muted block">Expanded measurement uncertainty</span>
          <span className="text-navy font-medium">{record.uncertaintySummary ?? '—'}</span>
        </div>
        <div className="sm:col-span-2">
          <span className="text-muted block">Documented decision rule</span>
          <span className="text-navy font-medium">{record.decisionRule ?? '—'}</span>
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

      <section
        aria-label="Metrological traceability"
        className="border-border shadow-card flex max-w-4xl flex-col gap-3 rounded-(--radius-card) border bg-white p-6 text-xs"
      >
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-navy text-base font-semibold">Metrological traceability (ISO 6.5)</h2>
          <span
            className={`${TRACEABILITY_BADGE[traceabilityStatus] ?? TRACEABILITY_BADGE.PENDING} rounded px-2 py-0.5 font-semibold`}
          >
            {traceabilityStatus}
          </span>
          <span className="text-muted">
            Approval gate: {requestRow?.currentStage ?? 'unlinked'}
          </span>
        </div>
        {traceabilityLinks.length === 0 ? (
          <p className="text-muted">
            No verified traceability chain is linked to this calibration record. Approval and
            certificate issue are blocked until the chain is established.
          </p>
        ) : (
          <ul className="flex flex-col gap-2">
            {traceabilityLinks.map((l) => (
              <li key={l.id} className="border-border rounded-lg border p-2">
                <span className="text-navy font-medium">
                  {l.provider?.name ?? 'Provider not linked'}
                </span>
                {l.provider?.accreditationNumber ? ` · ${l.provider.accreditationNumber}` : ''}
                {l.referenceStandard
                  ? ` · standard ${l.referenceStandard.standardCode} (${l.referenceStandard.nmiTraceabilityRef ?? 'no SI reference'})`
                  : ''}
                {` · status ${l.verificationStatus}`}
              </li>
            ))}
          </ul>
        )}
        {traceabilityIssues.length > 0 ? (
          <ul className="text-status-overdue flex flex-col gap-1">
            {traceabilityIssues.map((issue, i) => (
              <li key={`${issue.code}-${i}`}>
                [{issue.code}] {issue.message}
              </li>
            ))}
          </ul>
        ) : null}
        {gateSnapshots.length > 0 ? (
          <details className="text-muted">
            <summary className="cursor-pointer font-medium">
              Approval gate evidence snapshots
            </summary>
            <ul className="mt-2 flex flex-col gap-1">
              {gateSnapshots.map((h, i) => (
                <li key={i}>
                  {h.stage ?? 'stage'}: {h.traceabilitySnapshot?.status}
                  {(h.traceabilitySnapshot?.issues ?? []).map((issue) =>
                    issue.code ? ` [${issue.code}]` : '',
                  )}
                </li>
              ))}
            </ul>
          </details>
        ) : null}
      </section>

      <CalibrationObservationsPanel
        calibrationRecordId={record.id}
        initialRows={observations}
        canRecord={canRecordObs}
      />

      <ConformityPanelClient
        calibrationRecordId={record.id}
        initialRows={conformityRows}
        canEvaluate={canEvaluateConformity}
      />

      <CertificateLifecyclePanel
        calibrationRecordId={record.id}
        initialCertificates={generatedCertificates}
        canDraft={canDraftCertificate}
        canReview={hasPermission(session.user.role, 'certificate:upload')}
        canApprove={hasPermission(session.user.role, 'calibration:correct')}
        canIssue={hasPermission(session.user.role, 'certificate:delete')}
        canWithdraw={hasPermission(session.user.role, 'certificate:delete')}
        hasConformityEvaluation={conformityRows.length > 0}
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
