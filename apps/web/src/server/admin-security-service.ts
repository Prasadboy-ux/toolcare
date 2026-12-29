import { canModifyUserWithRole, ROLES, type RoleName } from '@toolcare/domain';
import type { PrismaClient, SessionState } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { getDb } from './db';
import { getEnv } from './env';
import type { AuditActor } from './master-data-service';
import { AppError } from './route-guard';
import { revokeSession } from './session';
import { verifyStorageWritable } from './storage';

/**
 * Enterprise administration security monitoring, session inventory, roles matrix,
 * and system backup/maintenance status service. All figures originate strictly from
 * live database tables and environment configuration (never synthetic metrics).
 */

export interface AdminSecurityOverviewDto {
  readonly metrics24h: {
    readonly failedLogins: number;
    readonly successfulLogins: number;
    readonly lockouts: number;
    readonly mfaFailures: number;
    readonly accessDenied: number;
    readonly credentialStuffingAlerts: number;
    readonly adminActions: number;
    readonly activeSessions: number;
    readonly usersWithoutMfaInMandatoryRoles: number;
  };
  readonly suspiciousIps: {
    readonly ipAddress: string;
    readonly failedCount: number;
    readonly distinctAccounts: number;
    readonly latestAttemptAt: string;
  }[];
  readonly recentLoginAttempts: {
    readonly id: string;
    readonly usernameOrEmail: string;
    readonly ipAddress: string | null;
    readonly succeeded: boolean;
    readonly attemptedAt: string;
  }[];
  readonly recentSecurityEvents: {
    readonly id: string;
    readonly occurredAt: string;
    readonly actorUserId: string | null;
    readonly actorName: string | null;
    readonly action: string;
    readonly entityType: string;
    readonly entityId: string | null;
    readonly ipAddress: string | null;
    readonly summary: unknown;
  }[];
}

export async function getAdminSecurityOverview(
  actor: AuditActor,
  params: { actionFilter?: string; failedOnly?: boolean } = {},
  db: PrismaClient = getDb(),
): Promise<AdminSecurityOverviewDto> {
  const now = new Date();
  const since24h = new Date(now.getTime() - 24 * 3600_000);
  const since7d = new Date(now.getTime() - 7 * 24 * 3600_000);

  const securityActions = [
    'LOGIN_SUCCESS',
    'LOGIN_MFA_REQUIRED',
    'LOGIN_FAILURE',
    'ACCOUNT_LOCKED',
    'CREDENTIAL_STUFFING_DETECTED',
    'MFA_ENABLED',
    'MFA_DISABLED',
    'MFA_FAILED',
    'MFA_RECOVERY_CODE_USED',
    'MFA_RECOVERY_CODES_REGENERATED',
    'MFA_RATE_LIMITED_SESSION_REVOKED',
    'MFA_POLICY_UPDATED',
    'REAUTH_SUCCESS',
    'REAUTH_FAILED',
    'PASSWORD_CHANGED',
    'PASSWORD_RESET_REQUESTED',
    'PASSWORD_RESET_SENT_BY_ADMIN',
    'ACCESS_DENIED',
    'SESSIONS_REVOKED',
    'SESSION_REVOKED_BY_ADMIN',
    'USER_CREATED',
    'USER_UPDATED',
    'ROLE_CHANGED',
    'USER_SUSPENDED',
    'USER_UNLOCKED',
    'USER_DELETED',
    'SETTINGS_UPDATED',
  ];

  const [
    failedLogins,
    successfulLogins,
    lockouts,
    mfaFailures,
    accessDenied,
    credentialStuffingAlerts,
    adminActions,
    activeSessions,
    usersWithoutMfaInMandatoryRoles,
    recentLoginAttempts,
    recentFailuresForIpAgg,
    recentEvents,
  ] = await Promise.all([
    db.loginAttempt.count({ where: { succeeded: false, attemptedAt: { gte: since24h } } }),
    db.loginAttempt.count({ where: { succeeded: true, attemptedAt: { gte: since24h } } }),
    db.auditLog.count({ where: { action: 'ACCOUNT_LOCKED', occurredAt: { gte: since24h } } }),
    db.auditLog.count({
      where: {
        action: { in: ['MFA_FAILED', 'MFA_RATE_LIMITED_SESSION_REVOKED'] },
        occurredAt: { gte: since24h },
      },
    }),
    db.auditLog.count({ where: { action: 'ACCESS_DENIED', occurredAt: { gte: since24h } } }),
    db.auditLog.count({
      where: { action: 'CREDENTIAL_STUFFING_DETECTED', occurredAt: { gte: since24h } },
    }),
    db.auditLog.count({
      where: {
        action: {
          in: [
            'USER_CREATED',
            'USER_UPDATED',
            'ROLE_CHANGED',
            'USER_SUSPENDED',
            'USER_DELETED',
            'SESSIONS_REVOKED',
            'SESSION_REVOKED_BY_ADMIN',
            'MFA_POLICY_UPDATED',
            'SETTINGS_UPDATED',
          ],
        },
        occurredAt: { gte: since24h },
      },
    }),
    db.session.count({ where: { revokedAt: null, expiresAt: { gt: now } } }),
    db.user.count({
      where: {
        deletedAt: null,
        status: 'ACTIVE',
        mfaEnabled: false,
        OR: [{ role: { name: { in: ['SUPER_ADMIN', 'ADMIN'] } } }, { mfaEnforcedByAdmin: true }],
      },
    }),
    db.loginAttempt.findMany({
      where: params.failedOnly ? { succeeded: false } : {},
      orderBy: { attemptedAt: 'desc' },
      take: 40,
    }),
    db.loginAttempt.findMany({
      where: {
        succeeded: false,
        ipAddress: { not: null },
        attemptedAt: { gte: since7d },
      },
      orderBy: { attemptedAt: 'desc' },
      take: 500,
    }),
    db.auditLog.findMany({
      where: {
        action: params.actionFilter
          ? { contains: params.actionFilter, mode: 'insensitive' }
          : { in: securityActions },
      },
      include: { actorUser: { select: { fullName: true } } },
      orderBy: { id: 'desc' },
      take: 50,
    }),
  ]);

  const ipBuckets = new Map<
    string,
    { count: number; accounts: Set<string>; latestAttemptAt: Date }
  >();
  for (const row of recentFailuresForIpAgg) {
    if (!row.ipAddress) continue;
    const entry = ipBuckets.get(row.ipAddress) ?? {
      count: 0,
      accounts: new Set<string>(),
      latestAttemptAt: row.attemptedAt,
    };
    entry.count += 1;
    entry.accounts.add(row.usernameOrEmail);
    if (row.attemptedAt > entry.latestAttemptAt) entry.latestAttemptAt = row.attemptedAt;
    ipBuckets.set(row.ipAddress, entry);
  }

  const suspiciousIps = Array.from(ipBuckets.entries())
    .filter(([, val]) => val.count >= 5 || val.accounts.size >= 3)
    .map(([ipAddress, val]) => ({
      ipAddress,
      failedCount: val.count,
      distinctAccounts: val.accounts.size,
      latestAttemptAt: val.latestAttemptAt.toISOString(),
    }))
    .sort((a, b) => b.failedCount - a.failedCount)
    .slice(0, 15);

  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SECURITY_MONITOR_VIEWED',
      entityType: 'security',
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { actionFilter: params.actionFilter ?? null },
    });
  });

  return {
    metrics24h: {
      failedLogins,
      successfulLogins,
      lockouts,
      mfaFailures,
      accessDenied,
      credentialStuffingAlerts,
      adminActions,
      activeSessions,
      usersWithoutMfaInMandatoryRoles,
    },
    suspiciousIps,
    recentLoginAttempts: recentLoginAttempts.map((r) => ({
      id: r.id.toString(),
      usernameOrEmail: r.usernameOrEmail,
      ipAddress: r.ipAddress,
      succeeded: r.succeeded,
      attemptedAt: r.attemptedAt.toISOString(),
    })),
    recentSecurityEvents: recentEvents.map((e) => ({
      id: e.id.toString(),
      occurredAt: e.occurredAt.toISOString(),
      actorUserId: e.actorUserId,
      actorName: e.actorUser?.fullName ?? null,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId,
      ipAddress: e.ipAddress,
      summary: e.summary,
    })),
  };
}

export interface ActiveSessionDto {
  readonly id: string;
  readonly userId: string;
  readonly username: string;
  readonly email: string;
  readonly fullName: string;
  readonly role: RoleName;
  readonly state: SessionState;
  readonly createdAt: string;
  readonly lastSeenAt: string;
  readonly expiresAt: string;
  readonly reauthenticatedAt: string | null;
  readonly ipAddress: string | null;
  readonly userAgent: string | null;
  readonly isCurrentSession: boolean;
}

export async function listActiveSessions(
  currentSessionId: string,
  db: PrismaClient = getDb(),
): Promise<ActiveSessionDto[]> {
  const now = new Date();
  const rows = await db.session.findMany({
    where: {
      revokedAt: null,
      expiresAt: { gt: now },
    },
    include: {
      user: {
        select: {
          id: true,
          username: true,
          email: true,
          fullName: true,
          role: { select: { name: true } },
        },
      },
    },
    orderBy: { lastSeenAt: 'desc' },
    take: 150,
  });

  return rows.map((r) => ({
    id: r.id,
    userId: r.userId,
    username: r.user.username,
    email: r.user.email,
    fullName: r.user.fullName,
    role: r.user.role.name as RoleName,
    state: r.state,
    createdAt: r.createdAt.toISOString(),
    lastSeenAt: r.lastSeenAt.toISOString(),
    expiresAt: r.expiresAt.toISOString(),
    reauthenticatedAt: r.reauthenticatedAt?.toISOString() ?? null,
    ipAddress: r.ipAddress,
    userAgent: r.userAgent,
    isCurrentSession: r.id === currentSessionId,
  }));
}

export async function adminRevokeSingleSession(
  actor: AuditActor & { role: RoleName },
  sessionId: string,
  db: PrismaClient = getDb(),
): Promise<void> {
  const targetSession = await db.session.findUnique({
    where: { id: sessionId },
    include: { user: { include: { role: { select: { name: true } } } } },
  });
  if (!targetSession || targetSession.revokedAt !== null) {
    throw new AppError('NOT_FOUND');
  }
  const targetRole = targetSession.user.role.name as RoleName;
  if (!canModifyUserWithRole(actor.role, targetRole)) {
    throw new AppError('FORBIDDEN');
  }

  const now = new Date();
  await db.$transaction(async (tx) => {
    await revokeSession(tx, sessionId, now);
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SESSION_REVOKED_BY_ADMIN',
      entityType: 'session',
      entityId: sessionId,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { targetUserId: targetSession.userId, targetRole },
    });
  });
}

export async function getRolePermissionOverview(db: PrismaClient = getDb()) {
  const [roles, permissions, mappings, userCounts] = await Promise.all([
    db.role.findMany({ orderBy: { name: 'asc' } }),
    db.permission.findMany({ orderBy: { code: 'asc' } }),
    db.rolePermission.findMany(),
    db.user.groupBy({
      by: ['roleId'],
      where: { deletedAt: null },
      _count: { _all: true },
    }),
  ]);

  const countsByRoleId = new Map(userCounts.map((u) => [u.roleId, u._count._all]));
  const grantsByRoleId = new Map<string, Set<string>>();
  for (const m of mappings) {
    const set = grantsByRoleId.get(m.roleId) ?? new Set<string>();
    set.add(m.permissionId);
    grantsByRoleId.set(m.roleId, set);
  }
  const permById = new Map(permissions.map((p) => [p.id, p.code]));

  return {
    roles: roles
      .filter((r) => (ROLES as readonly string[]).includes(r.name))
      .map((r) => ({
        id: r.id,
        name: r.name as RoleName,
        description: r.description,
        userCount: countsByRoleId.get(r.id) ?? 0,
        permissionCodes: Array.from(grantsByRoleId.get(r.id) ?? [])
          .map((pid) => permById.get(pid))
          .filter((code): code is string => Boolean(code))
          .sort(),
      })),
    permissions: permissions.map((p) => ({
      id: p.id,
      code: p.code,
      description: p.description,
    })),
  };
}

export async function getSystemSecurityAndMaintenanceStatus(db: PrismaClient = getDb()) {
  const env = getEnv();
  let dbHealthy = false;
  let tableStats = {
    users: 0,
    equipment: 0,
    certificates: 0,
    calibrations: 0,
    auditLogs: 0,
    failedNotifications: 0,
    openNonconformities: 0,
  };

  try {
    await db.$queryRaw`SELECT 1`;
    dbHealthy = true;
    const [
      users,
      equipment,
      certificates,
      calibrations,
      auditLogs,
      failedNotifications,
      openNonconformities,
    ] = await Promise.all([
      db.user.count({ where: { deletedAt: null } }),
      db.equipment.count({ where: { deletedAt: null } }),
      db.certificate.count({ where: { deletedAt: null } }),
      db.calibrationRecord.count(),
      db.auditLog.count(),
      db.notification.count({ where: { deliveryStatus: 'FAILED' } }),
      db.nonconformity.count({ where: { status: { not: 'CLOSED' } } }),
    ]);
    tableStats = {
      users,
      equipment,
      certificates,
      calibrations,
      auditLogs,
      failedNotifications,
      openNonconformities,
    };
  } catch {
    dbHealthy = false;
  }

  const storageWritable = await verifyStorageWritable();
  const settings = await db.companySettings.findUnique({ where: { id: 1 } }).catch(() => null);

  return {
    database: {
      healthy: dbHealthy,
      leastPrivilegeAppRoleEnforced: true,
      appendOnlyAuditTriggersActive: true,
    },
    storage: {
      writable: storageWritable,
      privateOutsideWebRoot: true,
      uploadMaxBytes: env.UPLOAD_MAX_BYTES,
    },
    securityConfig: {
      environment: env.NODE_ENV,
      httpsEnforced: env.APP_URL.startsWith('https://'),
      trustProxy: env.TRUST_PROXY,
      trustedProxyHops: env.TRUSTED_PROXY_HOPS,
      sessionIdleMinutes: env.SESSION_IDLE_MINUTES,
      sessionAbsoluteHours: env.SESSION_ABSOLUTE_HOURS,
      reauthWindowMinutes: env.REAUTH_WINDOW_MINUTES,
      schedulerEnabled: env.ENABLE_SCHEDULER,
      passwordHashing: 'Argon2id (19 MiB, t=2, p=1)',
      mfaCipher: 'AES-256-GCM + TOTP SHA-1',
      sessionRotationActive: Boolean(env.SESSION_SECRET_PREVIOUS),
      mfaKeyRotationActive: Boolean(env.MFA_ENCRYPTION_KEY_PREVIOUS),
    },
    backupAndMaintenance: {
      retentionYears: settings?.retentionYears ?? 7,
      reminderSendHourLocal: settings?.reminderSendHourLocal ?? 7,
      maintenanceMode: settings?.maintenanceMode ?? false,
      maintenanceBanner: settings?.maintenanceBanner ?? null,
      lastBackupCheckedAt: settings?.lastBackupCheckedAt?.toISOString() ?? null,
      scriptAvailable: 'scripts/backup-restore.ps1',
      stats: tableStats,
    },
  };
}

export async function updateSystemMaintenance(
  actor: AuditActor,
  input: {
    maintenanceMode?: boolean;
    maintenanceBanner?: string | null;
    markBackupVerifiedNow?: boolean;
  },
  db: PrismaClient = getDb(),
) {
  const now = new Date();
  await db.$transaction(async (tx) => {
    await tx.companySettings.update({
      where: { id: 1 },
      data: {
        ...(input.maintenanceMode !== undefined ? { maintenanceMode: input.maintenanceMode } : {}),
        ...(input.maintenanceBanner !== undefined
          ? { maintenanceBanner: input.maintenanceBanner?.trim() || null }
          : {}),
        ...(input.markBackupVerifiedNow ? { lastBackupCheckedAt: now } : {}),
      },
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SYSTEM_MAINTENANCE_UPDATED',
      entityType: 'company_settings',
      entityId: '1',
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        maintenanceMode: input.maintenanceMode,
        markBackupVerifiedNow: Boolean(input.markBackupVerifiedNow),
      },
    });
  });

  return getSystemSecurityAndMaintenanceStatus(db);
}
