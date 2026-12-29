import {
  DECISION_RULES,
  evaluateDecisionRule,
  newUuidV7,
  type ConformityOutcome,
  type DecisionRuleCode,
  type DecisionRuleResult,
} from '@toolcare/domain';
import type { Prisma, PrismaClient } from '@toolcare/db';
import { assertEquipmentScope, scopeFromActor, type ActorAccessScope } from './authorization';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';

/**
 * F-015: controlled ILAC G8 conformity evaluation (ISO/IEC 17025:2017 7.8.6).
 * Every statement of conformity is derived from a stored decision rule, measured value,
 * specification limits and expanded uncertainty; evaluations are append-only.
 */

export interface ConformityEvaluationDto {
  readonly id: string;
  readonly calibrationRecordId: string;
  readonly equipmentId: string;
  readonly decisionRule: DecisionRuleCode;
  readonly measuredValue: number;
  readonly unit: string;
  readonly lowerLimit: number | null;
  readonly upperLimit: number | null;
  readonly expandedUncertainty: number;
  readonly acceptanceLowerLimit: number | null;
  readonly acceptanceUpperLimit: number | null;
  readonly outcome: ConformityOutcome;
  readonly statement: string;
  readonly rationale: string;
  readonly sourceObservationId: string | null;
  readonly evaluatedByName: string;
  readonly evaluatedAt: string;
}

const INCLUDE = {
  evaluatedBy: { select: { fullName: true } },
} satisfies Prisma.ConformityEvaluationInclude;

function toDto(
  row: Prisma.ConformityEvaluationGetPayload<{ include: typeof INCLUDE }>,
): ConformityEvaluationDto {
  return {
    id: row.id,
    calibrationRecordId: row.calibrationRecordId,
    equipmentId: row.equipmentId,
    decisionRule: row.decisionRule as DecisionRuleCode,
    measuredValue: row.measuredValue,
    unit: row.unit,
    lowerLimit: row.lowerLimit,
    upperLimit: row.upperLimit,
    expandedUncertainty: row.expandedUncertainty,
    acceptanceLowerLimit: row.acceptanceLowerLimit,
    acceptanceUpperLimit: row.acceptanceUpperLimit,
    outcome: row.outcome as ConformityOutcome,
    statement: row.statement,
    rationale: row.rationale,
    sourceObservationId: row.sourceObservationId,
    evaluatedByName: row.evaluatedBy.fullName,
    evaluatedAt: row.evaluatedAt.toISOString(),
  };
}

export interface EvaluateConformityInput {
  readonly decisionRule: DecisionRuleCode;
  readonly measuredValue: number;
  readonly unit: string;
  readonly lowerLimit?: number | null;
  readonly upperLimit?: number | null;
  readonly expandedUncertainty: number;
  readonly sourceObservationId?: string | null;
}

function formatLimit(value: number | null): string {
  return value === null ? 'none' : String(Number(value.toFixed(6)));
}

export function buildConformityStatement(result: DecisionRuleResult, unit: string): string {
  const range = `specification [${formatLimit(result.lowerLimit)}, ${formatLimit(result.upperLimit)}] ${unit}`;
  const acceptance = `acceptance zone [${formatLimit(result.acceptanceLowerLimit)}, ${formatLimit(result.acceptanceUpperLimit)}] ${unit}`;
  if (result.outcome === 'INDETERMINATE') {
    return `INDETERMINATE: measured ${result.measuredValue} ${unit} with expanded uncertainty U=${result.expandedUncertainty} ${unit} does not permit a conforming or nonconforming statement under ${result.rule} (${range}; ${acceptance}).`;
  }
  const verdict = result.outcome === 'PASS' ? 'PASS (conforming)' : 'FAIL (nonconforming)';
  return `${verdict}: measured ${result.measuredValue} ${unit} with expanded uncertainty U=${result.expandedUncertainty} ${unit} evaluated under ${result.rule} (${range}; ${acceptance}).`;
}

export async function listConformityEvaluations(
  calibrationRecordId: string,
  db: PrismaClient = getDb(),
  scope?: ActorAccessScope,
): Promise<ConformityEvaluationDto[]> {
  if (scope?.kind === 'DEPARTMENT') {
    const cal = await db.calibrationRecord.findUnique({
      where: { id: calibrationRecordId },
      select: {
        id: true,
        equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
      },
    });
    if (!cal) throw new AppError('NOT_FOUND');
    assertEquipmentScope(scope, cal.equipment);
  }
  const rows = await db.conformityEvaluation.findMany({
    where: { calibrationRecordId },
    include: INCLUDE,
    orderBy: { evaluatedAt: 'desc' },
  });
  return rows.map(toDto);
}

export async function getLatestConformityEvaluation(
  calibrationRecordId: string,
  db: PrismaClient = getDb(),
): Promise<ConformityEvaluationDto | null> {
  const row = await db.conformityEvaluation.findFirst({
    where: { calibrationRecordId },
    include: INCLUDE,
    orderBy: { evaluatedAt: 'desc' },
  });
  return row ? toDto(row) : null;
}

export async function evaluateConformity(
  actor: AuditActor,
  calibrationRecordId: string,
  input: EvaluateConformityInput,
  db: PrismaClient = getDb(),
): Promise<ConformityEvaluationDto> {
  const calibration = await db.calibrationRecord.findUnique({
    where: { id: calibrationRecordId },
    select: {
      id: true,
      equipmentId: true,
      recordedByUserId: true,
      equipment: { select: { departmentId: true, ownerUserId: true, custodianUserId: true } },
      supersededBy: { select: { id: true } },
    },
  });
  if (!calibration) throw new AppError('NOT_FOUND');
  assertEquipmentScope(scopeFromActor(actor), calibration.equipment);
  if (calibration.supersededBy) {
    throw new AppError('CONFLICT', [{ field: 'calibrationRecordId', issue: 'record_superseded' }]);
  }
  // F-016: technical conformity assessment must be independent of the calibration recorder.
  if (actor.id === calibration.recordedByUserId) {
    throw new AppError('FORBIDDEN', [
      { field: 'evaluator', issue: 'must_be_independent_of_calibration_recorder' },
    ]);
  }
  if (!DECISION_RULES.includes(input.decisionRule)) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'decisionRule', issue: 'unsupported_rule' }]);
  }
  if (!input.unit?.trim()) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'unit', issue: 'required' }]);
  }
  if (
    !Number.isFinite(input.measuredValue) ||
    !Number.isFinite(input.expandedUncertainty) ||
    input.expandedUncertainty < 0
  ) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'expandedUncertainty', issue: 'must_be_finite_and_non_negative' },
    ]);
  }
  for (const [field, value] of [
    ['lowerLimit', input.lowerLimit],
    ['upperLimit', input.upperLimit],
  ] as const) {
    if (value !== undefined && value !== null && !Number.isFinite(value)) {
      throw new AppError('VALIDATION_FAILED', [{ field, issue: 'must_be_finite' }]);
    }
  }
  if (input.sourceObservationId) {
    const obs = await db.measurementObservation.findFirst({
      where: { id: input.sourceObservationId, calibrationRecordId },
      select: { id: true },
    });
    if (!obs) {
      throw new AppError('VALIDATION_FAILED', [
        { field: 'sourceObservationId', issue: 'must_belong_to_calibration_record' },
      ]);
    }
  }

  let result: DecisionRuleResult;
  try {
    result = evaluateDecisionRule({
      rule: input.decisionRule,
      measuredValue: input.measuredValue,
      lowerLimit: input.lowerLimit,
      upperLimit: input.upperLimit,
      expandedUncertainty: input.expandedUncertainty,
    });
  } catch (error) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'decisionRule', issue: (error as Error).message },
    ]);
  }

  const statement = buildConformityStatement(result, input.unit.trim());
  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.conformityEvaluation.create({
      data: {
        id,
        calibrationRecordId,
        equipmentId: calibration.equipmentId,
        decisionRule: result.rule,
        measuredValue: result.measuredValue,
        unit: input.unit.trim(),
        lowerLimit: result.lowerLimit,
        upperLimit: result.upperLimit,
        expandedUncertainty: result.expandedUncertainty,
        acceptanceLowerLimit: result.acceptanceLowerLimit,
        acceptanceUpperLimit: result.acceptanceUpperLimit,
        outcome: result.outcome,
        statement,
        rationale: result.rationale,
        snapshot: { input, result, statement } as unknown as Prisma.InputJsonObject,
        sourceObservationId: input.sourceObservationId ?? null,
        evaluatedByUserId: actor.id,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'CONFORMITY_EVALUATED',
      entityType: 'conformity_evaluation',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        calibrationRecordId,
        decisionRule: result.rule,
        outcome: result.outcome,
        expandedUncertainty: result.expandedUncertainty,
      },
    });
  });

  const created = await db.conformityEvaluation.findUniqueOrThrow({
    where: { id },
    include: INCLUDE,
  });
  return toDto(created);
}
