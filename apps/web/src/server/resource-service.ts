import { newUuidV7 } from '@toolcare/domain';
import type { PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { dateOnlyToIso, isoToDateOnly } from './equipment-service';
import type { AuditActor } from './master-data-service';
import { queueNotificationIfAbsent } from './notifications-service';
import { AppError } from './route-guard';

/**
 * ISO/IEC 17025:2017 Clauses 6.2 (Personnel Competency) & 6.3 (Environmental Conditions).
 */

export async function listCompetencyOverview(db: PrismaClient = getDb()) {
  const [competencies, trainings] = await Promise.all([
    db.personnelCompetency.findMany({
      include: {
        user: { select: { fullName: true, role: { select: { name: true } } } },
        authorizedBy: { select: { fullName: true } },
      },
      orderBy: [{ assessedOn: 'desc' }],
      take: 150,
    }),
    db.trainingRecord.findMany({
      include: {
        user: { select: { fullName: true } },
        verifiedBy: { select: { fullName: true } },
      },
      orderBy: [{ completedOn: 'desc' }],
      take: 150,
    }),
  ]);

  return {
    competencies: competencies.map((c) => ({
      id: c.id,
      userId: c.userId,
      userName: c.user.fullName,
      userRole: c.user.role.name,
      activityScope: c.activityScope,
      qualificationLevel: c.qualificationLevel,
      educationSummary: c.educationSummary,
      assessmentOutcome: c.assessmentOutcome,
      assessedOn: dateOnlyToIso(c.assessedOn)!,
      isAuthorized: c.isAuthorized && c.revokedAt === null,
      authorizedByName: c.authorizedBy?.fullName ?? null,
      authorizedAt: c.authorizedAt?.toISOString() ?? null,
      expiresOn: dateOnlyToIso(c.expiresOn),
      revokedAt: c.revokedAt?.toISOString() ?? null,
      notes: c.notes,
    })),
    trainings: trainings.map((t) => ({
      id: t.id,
      userId: t.userId,
      userName: t.user.fullName,
      courseTitle: t.courseTitle,
      providerName: t.providerName,
      completedOn: dateOnlyToIso(t.completedOn)!,
      effectivenessEval: t.effectivenessEval,
      verifiedByName: t.verifiedBy?.fullName ?? null,
    })),
  };
}

export async function createCompetencyRecord(
  actor: AuditActor,
  input: {
    userId: string;
    activityScope: string;
    qualificationLevel: string;
    educationSummary?: string | null;
    assessmentOutcome: string;
    assessedOn: string;
    expiresOn?: string | null;
    notes?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  const user = await db.user.findFirst({ where: { id: input.userId, deletedAt: null } });
  if (!user) throw new AppError('VALIDATION_FAILED', [{ field: 'userId', issue: 'not_found' }]);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.personnelCompetency.create({
      data: {
        id,
        userId: input.userId,
        activityScope: input.activityScope.trim(),
        qualificationLevel: input.qualificationLevel.trim(),
        educationSummary: input.educationSummary?.trim() || null,
        assessmentOutcome: input.assessmentOutcome.trim(),
        assessedOn: isoToDateOnly(input.assessedOn),
        isAuthorized: false,
        expiresOn: input.expiresOn ? isoToDateOnly(input.expiresOn) : null,
        notes: input.notes?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'COMPETENCY_ASSESSED',
      entityType: 'personnel_competency',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { targetUserId: input.userId, activityScope: input.activityScope },
    });
  });
  return { id };
}

export async function authorizeCompetency(
  actor: AuditActor,
  id: string,
  authorize: boolean,
  db: PrismaClient = getDb(),
): Promise<void> {
  const existing = await db.personnelCompetency.findUnique({ where: { id } });
  if (!existing) throw new AppError('NOT_FOUND');

  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.personnelCompetency.update({
      where: { id },
      data: authorize
        ? { isAuthorized: true, authorizedByUserId: actor.id, authorizedAt: now, revokedAt: null }
        : { isAuthorized: false, revokedAt: now },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: authorize ? 'COMPETENCY_AUTHORIZED' : 'COMPETENCY_REVOKED',
      entityType: 'personnel_competency',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { targetUserId: existing.userId, activityScope: existing.activityScope },
    });
  });
}

export async function createTrainingRecord(
  actor: AuditActor,
  input: {
    userId: string;
    courseTitle: string;
    providerName: string;
    completedOn: string;
    effectivenessEval?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  const user = await db.user.findFirst({ where: { id: input.userId, deletedAt: null } });
  if (!user) throw new AppError('VALIDATION_FAILED', [{ field: 'userId', issue: 'not_found' }]);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.trainingRecord.create({
      data: {
        id,
        userId: input.userId,
        courseTitle: input.courseTitle.trim(),
        providerName: input.providerName.trim(),
        completedOn: isoToDateOnly(input.completedOn),
        effectivenessEval: input.effectivenessEval?.trim() || null,
        verifiedByUserId: input.effectivenessEval ? actor.id : null,
        verifiedAt: input.effectivenessEval ? new Date() : null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'TRAINING_RECORDED',
      entityType: 'training_record',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { targetUserId: input.userId, courseTitle: input.courseTitle },
    });
  });
  return { id };
}

export async function listEnvironmentalOverview(db: PrismaClient = getDb()) {
  const [zones, logs] = await Promise.all([
    db.environmentalZone.findMany({
      include: {
        department: { select: { name: true } },
        monitoringEquipment: { select: { equipmentCode: true, currentStatus: true } },
      },
      orderBy: { code: 'asc' },
    }),
    db.environmentalLog.findMany({
      include: {
        zone: { select: { code: true, name: true } },
        recordedBy: { select: { fullName: true } },
      },
      orderBy: { recordedAt: 'desc' },
      take: 100,
    }),
  ]);

  return {
    zones: zones.map((z) => ({
      id: z.id,
      code: z.code,
      name: z.name,
      departmentName: z.department?.name ?? null,
      monitoringEquipmentCode: z.monitoringEquipment?.equipmentCode ?? null,
      tempMinC: Number(z.tempMinC),
      tempMaxC: Number(z.tempMaxC),
      humidityMinPct: Number(z.humidityMinPct),
      humidityMaxPct: Number(z.humidityMaxPct),
      isActive: z.isActive,
    })),
    logs: logs.map((l) => ({
      id: l.id,
      zoneId: l.zoneId,
      zoneCode: l.zone.code,
      zoneName: l.zone.name,
      recordedAt: l.recordedAt.toISOString(),
      recordedByName: l.recordedBy.fullName,
      temperatureC: Number(l.temperatureC),
      humidityPct: Number(l.humidityPct),
      isExcursion: l.isExcursion,
      excursionNotes: l.excursionNotes,
      correctiveActionTaken: l.correctiveActionTaken,
    })),
  };
}

export async function createEnvironmentalZone(
  actor: AuditActor,
  input: {
    code: string;
    name: string;
    departmentId?: string | null;
    monitoringEquipmentId?: string | null;
    tempMinC: number;
    tempMaxC: number;
    humidityMinPct: number;
    humidityMaxPct: number;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string }> {
  if (input.tempMinC >= input.tempMaxC) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'tempMaxC', issue: 'must_exceed_temp_min' }]);
  }
  if (
    input.humidityMinPct < 0 ||
    input.humidityMaxPct > 100 ||
    input.humidityMinPct >= input.humidityMaxPct
  ) {
    throw new AppError('VALIDATION_FAILED', [{ field: 'humidityMaxPct', issue: 'invalid_bounds' }]);
  }
  const code = input.code.trim().toUpperCase();
  const dup = await db.environmentalZone.findUnique({ where: { code } });
  if (dup) throw new AppError('CONFLICT', [{ field: 'code', issue: 'already_exists' }]);

  const id = newUuidV7();
  await db.$transaction(async (tx) => {
    await tx.environmentalZone.create({
      data: {
        id,
        code,
        name: input.name.trim(),
        departmentId: input.departmentId ?? null,
        monitoringEquipmentId: input.monitoringEquipmentId ?? null,
        tempMinC: input.tempMinC,
        tempMaxC: input.tempMaxC,
        humidityMinPct: input.humidityMinPct,
        humidityMaxPct: input.humidityMaxPct,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'ENVIRONMENTAL_ZONE_CREATED',
      entityType: 'environmental_zone',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { code, name: input.name.trim() },
    });
  });
  return { id };
}

export async function logEnvironmentalReading(
  actor: AuditActor,
  input: {
    zoneId: string;
    temperatureC: number;
    humidityPct: number;
    excursionNotes?: string | null;
    correctiveActionTaken?: string | null;
  },
  db: PrismaClient = getDb(),
): Promise<{ id: string; isExcursion: boolean }> {
  const zone = await db.environmentalZone.findUnique({ where: { id: input.zoneId } });
  if (!zone) throw new AppError('NOT_FOUND');

  const isExcursion =
    input.temperatureC < Number(zone.tempMinC) ||
    input.temperatureC > Number(zone.tempMaxC) ||
    input.humidityPct < Number(zone.humidityMinPct) ||
    input.humidityPct > Number(zone.humidityMaxPct);

  const now = new Date();
  const id = newUuidV7(now.getTime());

  await db.$transaction(async (tx) => {
    await tx.environmentalLog.create({
      data: {
        id,
        zoneId: zone.id,
        recordedAt: now,
        recordedByUserId: actor.id,
        temperatureC: input.temperatureC,
        humidityPct: input.humidityPct,
        isExcursion,
        excursionNotes: input.excursionNotes?.trim() || null,
        correctiveActionTaken: input.correctiveActionTaken?.trim() || null,
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: isExcursion ? 'ENVIRONMENTAL_EXCURSION_LOGGED' : 'ENVIRONMENTAL_READING_LOGGED',
      entityType: 'environmental_log',
      entityId: id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        zoneCode: zone.code,
        temperatureC: input.temperatureC,
        humidityPct: input.humidityPct,
        isExcursion,
      },
    });
  });

  if (isExcursion) {
    const qaUsers = await db.user.findMany({
      where: { status: 'ACTIVE', deletedAt: null, role: { name: 'QA_MANAGER' } },
      select: { id: true },
    });
    for (const qm of qaUsers) {
      await queueNotificationIfAbsent(db, {
        recipientUserId: qm.id,
        eventType: 'ENVIRONMENTAL_EXCURSION',
        entityType: 'environmental_zone',
        entityId: zone.id,
        title: `Environmental excursion in ${zone.code}`,
        body: `Temp ${input.temperatureC} C / RH ${input.humidityPct}% exceeded limits (${zone.tempMinC}-${zone.tempMaxC} C, ${zone.humidityMinPct}-${zone.humidityMaxPct}%).`,
        channel: 'IN_APP',
        dedupeKey: `ENV_EXCURSION:${id}:${qm.id}`,
        now,
      });
    }
  }

  return { id, isExcursion };
}
