import { daysBetweenIsoDates, newUuidV7, todayInTimeZone } from '@toolcare/domain';
import { createPgClient, type Prisma, type PrismaClient } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { recomputeEquipmentStatus } from './calibration-service';
import { getDb } from './db';
import { getEnv } from './env';
import { dateOnlyToIso, deriveReadTimeEquipmentStatus } from './equipment-service';
import { renderEmailTemplate, sendEmail } from './mailer';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';

/**
 * Notifications & daily reminder scheduler (NOTIFICATION_DESIGN.md, C-08, C-12).
 * - Uses a dedicated non-pooled PostgreSQL advisory lock session so concurrent instances never
 *   double-send or unlock on a pooled connection mismatch.
 * - Uses unique `dedupe_key` per recipient/event/window/date.
 * - Retries failed email deliveries up to 3 times with exponential backoff (1m, 5m, 15m),
 *   then marks FAILED for admin visibility.
 */

const RETRY_BACKOFF_MINUTES = [1, 5, 15] as const;
const MAX_RETRIES = 3;

function localHourInTimeZone(date: Date, timeZone: string): number {
  const hourStr = new Intl.DateTimeFormat('en-US', {
    timeZone,
    hour: 'numeric',
    hourCycle: 'h23',
  }).format(date);
  const parsed = Number.parseInt(hourStr, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface NotificationDto {
  readonly id: string;
  readonly eventType: string;
  readonly entityType: string;
  readonly entityId: string | null;
  readonly title: string;
  readonly body: string;
  readonly channel: 'IN_APP' | 'EMAIL';
  readonly deliveryStatus: 'PENDING' | 'SENT' | 'FAILED';
  readonly retryCount: number;
  readonly lastError: string | null;
  readonly readAt: string | null;
  readonly sentAt: string | null;
  readonly createdAt: string;
}

export type EmailSender = (params: {
  to: string;
  subject: string;
  text: string;
  html: string;
}) => Promise<void>;

export async function queueNotificationIfAbsent(
  db: PrismaClient | Prisma.TransactionClient,
  input: {
    recipientUserId: string;
    eventType: string;
    entityType: string;
    entityId: string | null;
    title: string;
    body: string;
    channel: 'IN_APP' | 'EMAIL';
    dedupeKey: string;
    now: Date;
  },
): Promise<boolean> {
  const existing = await db.notification.findUnique({
    where: { dedupeKey: input.dedupeKey },
    select: { id: true },
  });
  if (existing) return false;
  try {
    await db.notification.create({
      data: {
        id: newUuidV7(input.now.getTime()),
        recipientUserId: input.recipientUserId,
        eventType: input.eventType,
        entityType: input.entityType,
        entityId: input.entityId,
        title: input.title.slice(0, 200),
        body: input.body,
        channel: input.channel,
        deliveryStatus: input.channel === 'IN_APP' ? 'SENT' : 'PENDING',
        sentAt: input.channel === 'IN_APP' ? input.now : null,
        dedupeKey: input.dedupeKey.slice(0, 200),
        createdAt: input.now,
      },
    });
    return true;
  } catch (error) {
    if ((error as { code?: string }).code === 'P2002') return false;
    throw error;
  }
}

export async function processPendingEmailNotifications(
  db: PrismaClient = getDb(),
  options: { now?: Date; sender?: EmailSender; companyName?: string } = {},
): Promise<{ sent: number; retried: number; failed: number }> {
  const now = options.now ?? new Date();
  const sender = options.sender ?? sendEmail;
  const companyName = options.companyName ?? getEnv().COMPANY_NAME;

  const pending = await db.notification.findMany({
    where: {
      channel: 'EMAIL',
      deliveryStatus: 'PENDING',
      OR: [{ nextRetryAt: null }, { nextRetryAt: { lte: now } }],
    },
    include: { recipient: { select: { email: true } } },
    orderBy: { createdAt: 'asc' },
    take: 50,
  });

  let sent = 0;
  let retried = 0;
  let failed = 0;

  for (const item of pending) {
    const tpl = renderEmailTemplate({
      companyName,
      heading: item.title,
      bodyLines: [item.body],
    });
    try {
      await sender({ to: item.recipient.email, subject: item.title, ...tpl });
      await db.notification.update({
        where: { id: item.id },
        data: { deliveryStatus: 'SENT', sentAt: now, lastError: null, nextRetryAt: null },
      });
      sent++;
    } catch (error) {
      const nextRetry = item.retryCount + 1;
      const errMsg = (error instanceof Error ? error.message : 'SMTP failure').slice(0, 480);
      if (nextRetry >= MAX_RETRIES) {
        await db.notification.update({
          where: { id: item.id },
          data: {
            deliveryStatus: 'FAILED',
            retryCount: nextRetry,
            lastError: errMsg,
            nextRetryAt: null,
          },
        });
        failed++;
      } else {
        const delayMin = RETRY_BACKOFF_MINUTES[nextRetry - 1] ?? 15;
        await db.notification.update({
          where: { id: item.id },
          data: {
            retryCount: nextRetry,
            nextRetryAt: new Date(now.getTime() + delayMin * 60_000),
            lastError: errMsg,
          },
        });
        retried++;
      }
    }
  }

  return { sent, retried, failed };
}

export async function runDailyReminderJob(
  db: PrismaClient = getDb(),
  options: { now?: Date; sender?: EmailSender; respectSendHour?: boolean } = {},
): Promise<{
  locked: boolean;
  recomputed: number;
  queued: number;
  delivery: { sent: number; retried: number; failed: number };
}> {
  const now = options.now ?? new Date();
  const env = getEnv();
  const settings = await db.companySettings.findUnique({ where: { id: 1 } });
  const targetHour = settings?.reminderSendHourLocal ?? 7;
  if (options.respectSendHour && localHourInTimeZone(now, env.APP_TIME_ZONE) !== targetHour) {
    // Still process email retries on hourly ticks even outside reminder enqueue hour.
    const delivery = await processPendingEmailNotifications(db, {
      now,
      sender: options.sender,
      companyName: settings?.companyName ?? env.COMPANY_NAME,
    });
    return { locked: true, recomputed: 0, queued: 0, delivery };
  }

  // Dedicated pg.Client ensures pg_try_advisory_lock and pg_advisory_unlock execute on the exact
  // same physical backend connection rather than across arbitrary Prisma pool connections.
  const lockClient = createPgClient(env.DATABASE_URL);
  await lockClient.connect();
  let lockAcquired = false;
  try {
    const lockRes = await lockClient.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(hashtext('toolcare_daily_reminders')) AS locked",
    );
    lockAcquired = Boolean(lockRes.rows[0]?.locked);
    if (!lockAcquired) {
      return {
        locked: false,
        recomputed: 0,
        queued: 0,
        delivery: { sent: 0, retried: 0, failed: 0 },
      };
    }

    const reminderWindows = settings?.reminderWindowDays ?? [30, 14, 7];
    const companyName = settings?.companyName ?? env.COMPANY_NAME;
    const todayLocal = todayInTimeZone(now, env.APP_TIME_ZONE);

    const activeEquipment = await db.equipment.findMany({
      where: { deletedAt: null },
      include: {
        department: { select: { headUserId: true } },
      },
    });

    const dueWindowDays = settings?.calibrationDueWindowDays ?? 14;
    let recomputed = 0;
    let queued = 0;

    for (const eq of activeEquipment) {
      const derived = deriveReadTimeEquipmentStatus(
        {
          currentStatus: eq.currentStatus,
          calibrationRequired: eq.calibrationRequired,
          nextDueDate: eq.nextDueDate,
          restrictedUse: eq.restrictedUse,
          restrictionText: eq.restrictionText,
        },
        dueWindowDays,
        todayLocal,
      );
      if (
        derived.status !== eq.currentStatus ||
        derived.restricted !== eq.restrictedUse ||
        (derived.restrictionText ?? null) !== eq.restrictionText
      ) {
        await db.$transaction(async (tx) => {
          await recomputeEquipmentStatus(tx, eq.id, {
            reason: 'DAILY_STATUS_CHECK',
            actorUserId: null,
            now,
          });
        });
        recomputed++;
      }

      const recipientId = eq.ownerUserId ?? eq.department.headUserId;
      if (!recipientId || !eq.calibrationRequired || !eq.nextDueDate) continue;

      const dueIso = dateOnlyToIso(eq.nextDueDate)!;
      const daysLeft = daysBetweenIsoDates(todayLocal, dueIso);

      if (daysLeft < 0) {
        const key = `OVERDUE:${eq.id}:${recipientId}:${todayLocal}`;
        const created = await queueNotificationIfAbsent(db, {
          recipientUserId: recipientId,
          eventType: 'CALIBRATION_OVERDUE',
          entityType: 'equipment',
          entityId: eq.id,
          title: `Calibration overdue: ${eq.equipmentCode}`,
          body: `${eq.name} (${eq.equipmentCode}) calibration was due on ${dueIso}.`,
          channel: 'EMAIL',
          dedupeKey: key,
          now,
        });
        if (created) queued++;
      } else if (reminderWindows.includes(daysLeft)) {
        const key = `REMINDER:${eq.id}:${recipientId}:${daysLeft}:${dueIso}`;
        const created = await queueNotificationIfAbsent(db, {
          recipientUserId: recipientId,
          eventType: 'CALIBRATION_REMINDER',
          entityType: 'equipment',
          entityId: eq.id,
          title: `Calibration due in ${daysLeft} days: ${eq.equipmentCode}`,
          body: `${eq.name} (${eq.equipmentCode}) calibration is due on ${dueIso}.`,
          channel: 'EMAIL',
          dedupeKey: key,
          now,
        });
        if (created) queued++;
      }
    }

    // Open corrective maintenance alerts to department heads (C-12).
    const openCorrective = await db.maintenanceRecord.findMany({
      where: { maintenanceType: 'CORRECTIVE', completionStatus: 'OPEN' },
      include: {
        equipment: {
          include: { department: { select: { headUserId: true } } },
        },
      },
    });
    for (const mnt of openCorrective) {
      const headId = mnt.equipment.department.headUserId;
      if (!headId) continue;
      const key = `MAINTENANCE_OPEN:${mnt.id}:${headId}:${todayLocal}`;
      const created = await queueNotificationIfAbsent(db, {
        recipientUserId: headId,
        eventType: 'MAINTENANCE_OPEN',
        entityType: 'maintenance_record',
        entityId: mnt.id,
        title: `Open corrective maintenance: ${mnt.equipment.equipmentCode}`,
        body: `Maintenance "${mnt.title}" is open on ${mnt.equipment.name} (${mnt.equipment.equipmentCode}).`,
        channel: 'IN_APP',
        dedupeKey: key,
        now,
      });
      if (created) queued++;
    }

    // Open OOT / Conditional investigations alerts to QA Managers (ISO 7.10).
    const [openInvestigations, qaManagers] = await Promise.all([
      db.investigation.findMany({
        where: { status: 'OPEN' },
        include: { equipment: { select: { equipmentCode: true, name: true } } },
      }),
      db.user.findMany({
        where: {
          status: 'ACTIVE',
          deletedAt: null,
          role: { name: 'QA_MANAGER' },
        },
        select: { id: true },
      }),
    ]);
    for (const inv of openInvestigations) {
      for (const qm of qaManagers) {
        const key = `INVESTIGATION_OPENED:${inv.id}:${qm.id}:${todayLocal}`;
        const created = await queueNotificationIfAbsent(db, {
          recipientUserId: qm.id,
          eventType: 'INVESTIGATION_OPENED',
          entityType: 'investigation',
          entityId: inv.id,
          title: `Open investigation: ${inv.equipment.equipmentCode}`,
          body: `${inv.triggerResult} investigation awaiting review for ${inv.equipment.name} (${inv.equipment.equipmentCode}).`,
          channel: 'IN_APP',
          dedupeKey: key,
          now,
        });
        if (created) queued++;
      }
    }

    const delivery = await processPendingEmailNotifications(db, {
      now,
      sender: options.sender,
      companyName,
    });

    return { locked: true, recomputed, queued, delivery };
  } finally {
    if (lockAcquired) {
      await lockClient
        .query("SELECT pg_advisory_unlock(hashtext('toolcare_daily_reminders'))")
        .catch(() => {});
    }
    await lockClient.end().catch(() => {});
  }
}

export async function listUserNotifications(
  userId: string,
  includeFailedAdmin: boolean,
  db: PrismaClient = getDb(),
): Promise<{
  data: NotificationDto[];
  failedDeliveries: (NotificationDto & { recipientEmail: string })[];
}> {
  const rows = await db.notification.findMany({
    where: { recipientUserId: userId },
    orderBy: { createdAt: 'desc' },
    take: 50,
  });

  const failedRows = includeFailedAdmin
    ? await db.notification.findMany({
        where: { deliveryStatus: 'FAILED' },
        include: { recipient: { select: { email: true } } },
        orderBy: { createdAt: 'desc' },
        take: 50,
      })
    : [];

  const mapRow = (r: (typeof rows)[number]): NotificationDto => ({
    id: r.id,
    eventType: r.eventType,
    entityType: r.entityType,
    entityId: r.entityId,
    title: r.title,
    body: r.body,
    channel: r.channel,
    deliveryStatus: r.deliveryStatus,
    retryCount: r.retryCount,
    lastError: r.lastError,
    readAt: r.readAt?.toISOString() ?? null,
    sentAt: r.sentAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
  });

  return {
    data: rows.map(mapRow),
    failedDeliveries: failedRows.map((r) => ({
      ...mapRow(r),
      recipientEmail: r.recipient.email,
    })),
  };
}

export async function markNotificationRead(
  userId: string,
  id: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const updated = await db.notification.updateMany({
    where: { id, recipientUserId: userId, readAt: null },
    data: { readAt: new Date() },
  });
  if (updated.count === 0) {
    const owned = await db.notification.findFirst({ where: { id, recipientUserId: userId } });
    if (!owned) throw new AppError('NOT_FOUND');
  }
}

export async function sendTestNotificationToSelf(
  actor: AuditActor & { email: string },
  db: PrismaClient = getDb(),
): Promise<void> {
  const companyName = getEnv().COMPANY_NAME;
  const tpl = renderEmailTemplate({
    companyName,
    heading: 'ToolCare test notification',
    bodyLines: ['This is a test email sent from your ToolCare notifications console.'],
  });
  await sendEmail({ to: actor.email, subject: 'ToolCare test notification', ...tpl });
  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'NOTIFICATION_TEST_SENT',
      entityType: 'user',
      entityId: actor.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });
  });
}
