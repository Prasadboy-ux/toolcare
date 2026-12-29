import {
  evaluateUncertaintyBudget,
  newUuidV7,
  type EvaluatedUncertaintyCorrelationPair,
  type ProbabilityDistribution,
  type UncertaintyComponentInput,
  type UncertaintyComponentType,
  type UncertaintyCorrelationPairInput,
} from '@toolcare/domain';
import type { Prisma, PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';

/**
 * Phase 5 & ISO 7.6 Measurement Uncertainty Workspace service.
 * Calculates GUM / ILAC P14 budgets numerically and locks approved revisions cleanly.
 */

export async function listUncertaintyBudgets(db: PrismaClient = getDb()) {
  const rows = await db.uncertaintyBudget.findMany({
    include: {
      equipment: { select: { equipmentCode: true, name: true } },
      preparedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      components: { orderBy: { sortOrder: 'asc' } },
    },
    orderBy: [{ createdAt: 'desc' }],
    take: 100,
  });

  return rows.map((b) => ({
    id: b.id,
    budgetCode: b.budgetCode,
    title: b.title,
    measurand: b.measurand,
    unit: b.unit,
    equipmentId: b.equipmentId,
    equipmentCode: b.equipment?.equipmentCode ?? null,
    equipmentName: b.equipment?.name ?? null,
    methodProcedureRef: b.methodProcedureRef,
    calculationMethodology: b.calculationMethodology,
    combinedUncertainty: Number(b.combinedUncertainty),
    effectiveDof: Number(b.effectiveDof),
    coverageFactorK: Number(b.coverageFactorK),
    coverageProbabilityPct: Number(b.coverageProbabilityPct),
    expandedUncertainty: Number(b.expandedUncertainty),
    versionNumber: b.versionNumber,
    status: b.status,
    preparedByName: b.preparedBy.fullName,
    approvedByName: b.approvedBy?.fullName ?? null,
    approvedAt: b.approvedAt?.toISOString() ?? null,
    notes: b.notes,
    correlationAssumption:
      b.correlationAssumption ??
      'Independent input quantities assumed (all pairwise correlation coefficients r_ij = 0 per JCGM 100:2008 §5.1.2).',
    correlations: Array.isArray(b.correlationPairsJson)
      ? (b.correlationPairsJson as unknown as EvaluatedUncertaintyCorrelationPair[])
      : [],
    components: b.components.map((c) => ({
      id: c.id,
      symbol: c.symbol,
      description: c.description,
      componentType: c.componentType as UncertaintyComponentType,
      distribution: c.distribution as ProbabilityDistribution,
      inputValue: Number(c.inputValue),
      unit: c.unit,
      divisor: Number(c.divisor),
      sensitivityCoeff: Number(c.sensitivityCoeff),
      degreesOfFreedom: c.degreesOfFreedom,
      standardUncertainty: Number(c.standardUncertainty),
      contributionPct: Number(c.contributionPct),
      sourceReference: c.sourceReference,
    })),
  }));
}

export async function createUncertaintyBudget(
  actor: AuditActor,
  input: {
    budgetCode: string;
    title: string;
    measurand: string;
    unit: string;
    equipmentId?: string | null;
    calibrationRecordId?: string | null;
    methodProcedureRef: string;
    calculationMethodology: string;
    coverageProbabilityPct?: number;
    overrideCoverageFactorK?: number | null;
    hasUnsupportedCovariance?: boolean;
    correlations?: readonly UncertaintyCorrelationPairInput[];
    notes?: string | null;
    components: readonly UncertaintyComponentInput[];
  },
  db: PrismaClient = getDb(),
) {
  const budgetCode = input.budgetCode.trim().toUpperCase();
  const dup = await db.uncertaintyBudget.findUnique({ where: { budgetCode } });
  if (dup) throw new AppError('CONFLICT', [{ field: 'budgetCode', issue: 'already_exists' }]);

  let evaluated;
  try {
    evaluated = evaluateUncertaintyBudget({
      targetUnit: input.unit,
      coverageProbabilityPct: input.coverageProbabilityPct,
      overrideCoverageFactorK: input.overrideCoverageFactorK,
      hasUnsupportedCovariance: input.hasUnsupportedCovariance,
      correlations: input.correlations,
      components: input.components,
    });
  } catch (error) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'components', issue: error instanceof Error ? error.message : 'invalid_components' },
    ]);
  }

  const now = new Date();
  const id = newUuidV7(now.getTime());

  await db.$transaction(async (tx) => {
    await tx.uncertaintyBudget.create({
      data: {
        id,
        budgetCode,
        title: input.title.trim(),
        measurand: input.measurand.trim(),
        unit: evaluated.targetUnit,
        equipmentId: input.equipmentId ?? null,
        calibrationRecordId: input.calibrationRecordId ?? null,
        methodProcedureRef: input.methodProcedureRef.trim(),
        calculationMethodology: input.calculationMethodology.trim(),
        combinedUncertainty: evaluated.combinedUncertainty,
        effectiveDof: evaluated.effectiveDof,
        coverageFactorK: evaluated.coverageFactorK,
        coverageProbabilityPct: evaluated.coverageProbabilityPct,
        expandedUncertainty: evaluated.expandedUncertainty,
        correlationPairsJson: evaluated.correlations as unknown as Prisma.InputJsonValue,
        correlationAssumption: evaluated.correlationAssumption,
        versionNumber: 1,
        status: 'DRAFT',
        preparedByUserId: actor.id,
        notes: input.notes?.trim() || null,
      },
    });
    for (let idx = 0; idx < evaluated.components.length; idx++) {
      const comp = evaluated.components[idx]!;
      await tx.uncertaintyComponent.create({
        data: {
          id: newUuidV7(now.getTime()),
          budgetId: id,
          symbol: comp.symbol,
          description: comp.description,
          componentType: comp.componentType,
          distribution: comp.distribution,
          inputValue: comp.convertedInputValue,
          unit: comp.unit,
          divisor: comp.divisor,
          sensitivityCoeff: comp.sensitivityCoeff,
          degreesOfFreedom: comp.degreesOfFreedom,
          standardUncertainty: comp.standardUncertainty,
          contributionPct: comp.contributionPct,
          sourceReference: comp.sourceReference,
          sortOrder: idx,
        },
      });
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'UNCERTAINTY_BUDGET_CREATED',
      entityType: 'uncertainty_budget',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        budgetCode,
        combinedUncertainty: evaluated.combinedUncertainty,
        expandedUncertainty: evaluated.expandedUncertainty,
        k: evaluated.coverageFactorK,
      },
    });
  });

  return { id, budgetCode, evaluated };
}

export async function approveUncertaintyBudget(
  actor: AuditActor,
  id: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.uncertaintyBudget.findUnique({ where: { id } });
  if (!existing) throw new AppError('NOT_FOUND');
  if (existing.status !== 'DRAFT') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'must_be_draft' }]);
  }
  if (existing.preparedByUserId === actor.id) {
    throw new AppError('FORBIDDEN', [{ field: 'approval', issue: 'self_approval_not_allowed' }]);
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.uncertaintyBudget.update({
      where: { id },
      data: {
        status: 'APPROVED',
        approvedByUserId: actor.id,
        approvedAt: now,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'UNCERTAINTY_BUDGET_APPROVED',
      entityType: 'uncertainty_budget',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { budgetCode: existing.budgetCode, versionNumber: existing.versionNumber },
    });
  });
}

export async function reviseUncertaintyBudget(
  actor: AuditActor,
  sourceId: string,
  input: {
    notes?: string | null;
    coverageProbabilityPct?: number;
    overrideCoverageFactorK?: number | null;
    hasUnsupportedCovariance?: boolean;
    correlations?: readonly UncertaintyCorrelationPairInput[];
    components: readonly UncertaintyComponentInput[];
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; budgetCode: string; versionNumber: number }> {
  const existing = await db.uncertaintyBudget.findUnique({ where: { id: sourceId } });
  if (!existing) throw new AppError('NOT_FOUND');
  if (existing.status !== 'APPROVED') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'only_approved_can_be_revised' }]);
  }

  const inheritedCorrelations =
    input.correlations ??
    (Array.isArray(existing.correlationPairsJson)
      ? (existing.correlationPairsJson as unknown as UncertaintyCorrelationPairInput[])
      : undefined);

  let evaluated;
  try {
    evaluated = evaluateUncertaintyBudget({
      targetUnit: existing.unit,
      coverageProbabilityPct:
        input.coverageProbabilityPct ?? Number(existing.coverageProbabilityPct),
      overrideCoverageFactorK: input.overrideCoverageFactorK,
      hasUnsupportedCovariance: input.hasUnsupportedCovariance,
      correlations: inheritedCorrelations,
      components: input.components,
    });
  } catch (error) {
    throw new AppError('VALIDATION_FAILED', [
      { field: 'components', issue: error instanceof Error ? error.message : 'invalid_components' },
    ]);
  }

  const nextVersion = existing.versionNumber + 1;
  const baseCode = existing.budgetCode.replace(/-R\d+$/, '');
  const nextCode = `${baseCode}-R${nextVersion}`.slice(0, 60);
  const now = new Date();
  const newId = newUuidV7(now.getTime());

  await db.$transaction(async (tx) => {
    await tx.uncertaintyBudget.update({
      where: { id: sourceId },
      data: { status: 'SUPERSEDED' },
    });
    await tx.uncertaintyBudget.create({
      data: {
        id: newId,
        budgetCode: nextCode,
        title: existing.title,
        measurand: existing.measurand,
        unit: existing.unit,
        equipmentId: existing.equipmentId,
        calibrationRecordId: existing.calibrationRecordId,
        methodProcedureRef: existing.methodProcedureRef,
        calculationMethodology: existing.calculationMethodology,
        combinedUncertainty: evaluated.combinedUncertainty,
        effectiveDof: evaluated.effectiveDof,
        coverageFactorK: evaluated.coverageFactorK,
        coverageProbabilityPct: evaluated.coverageProbabilityPct,
        expandedUncertainty: evaluated.expandedUncertainty,
        correlationPairsJson: evaluated.correlations as unknown as Prisma.InputJsonValue,
        correlationAssumption: evaluated.correlationAssumption,
        versionNumber: nextVersion,
        status: 'DRAFT',
        preparedByUserId: actor.id,
        notes: input.notes?.trim() || existing.notes,
      },
    });
    for (let idx = 0; idx < evaluated.components.length; idx++) {
      const comp = evaluated.components[idx]!;
      await tx.uncertaintyComponent.create({
        data: {
          id: newUuidV7(now.getTime()),
          budgetId: newId,
          symbol: comp.symbol,
          description: comp.description,
          componentType: comp.componentType,
          distribution: comp.distribution,
          inputValue: comp.convertedInputValue,
          unit: comp.unit,
          divisor: comp.divisor,
          sensitivityCoeff: comp.sensitivityCoeff,
          degreesOfFreedom: comp.degreesOfFreedom,
          standardUncertainty: comp.standardUncertainty,
          contributionPct: comp.contributionPct,
          sourceReference: comp.sourceReference,
          sortOrder: idx,
        },
      });
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'UNCERTAINTY_BUDGET_REVISED',
      entityType: 'uncertainty_budget',
      entityId: newId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { supersededId: sourceId, nextCode, nextVersion },
    });
  });

  return { id: newId, budgetCode: nextCode, versionNumber: nextVersion };
}

export async function getUncertaintyBudgetById(id: string, db: PrismaClient = getDb()) {
  const b = await db.uncertaintyBudget.findUnique({
    where: { id },
    include: {
      equipment: { select: { equipmentCode: true, name: true } },
      preparedBy: { select: { fullName: true } },
      approvedBy: { select: { fullName: true } },
      components: { orderBy: { sortOrder: 'asc' } },
    },
  });
  if (!b) throw new AppError('NOT_FOUND');

  return {
    id: b.id,
    budgetCode: b.budgetCode,
    title: b.title,
    measurand: b.measurand,
    unit: b.unit,
    equipmentId: b.equipmentId,
    equipmentCode: b.equipment?.equipmentCode ?? null,
    equipmentName: b.equipment?.name ?? null,
    methodProcedureRef: b.methodProcedureRef,
    calculationMethodology: b.calculationMethodology,
    combinedUncertainty: Number(b.combinedUncertainty),
    effectiveDof: Number(b.effectiveDof),
    coverageFactorK: Number(b.coverageFactorK),
    coverageProbabilityPct: Number(b.coverageProbabilityPct),
    expandedUncertainty: Number(b.expandedUncertainty),
    versionNumber: b.versionNumber,
    status: b.status,
    preparedByName: b.preparedBy.fullName,
    approvedByName: b.approvedBy?.fullName ?? null,
    approvedAt: b.approvedAt?.toISOString() ?? null,
    notes: b.notes,
    correlationAssumption:
      b.correlationAssumption ??
      'Independent input quantities assumed (all pairwise correlation coefficients r_ij = 0 per JCGM 100:2008 §5.1.2).',
    correlations: Array.isArray(b.correlationPairsJson)
      ? (b.correlationPairsJson as unknown as EvaluatedUncertaintyCorrelationPair[])
      : [],
    components: b.components.map((c) => ({
      id: c.id,
      symbol: c.symbol,
      description: c.description,
      componentType: c.componentType as UncertaintyComponentType,
      distribution: c.distribution as ProbabilityDistribution,
      inputValue: Number(c.inputValue),
      unit: c.unit,
      divisor: Number(c.divisor),
      sensitivityCoeff: Number(c.sensitivityCoeff),
      degreesOfFreedom: c.degreesOfFreedom,
      standardUncertainty: Number(c.standardUncertainty),
      contributionPct: Number(c.contributionPct),
      sourceReference: c.sourceReference,
    })),
  };
}
