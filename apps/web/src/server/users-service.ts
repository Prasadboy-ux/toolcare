import {
  canAssignRole,
  canModifyUserWithRole,
  isMandatoryMfaRole,
  newUuidV7,
  type RoleName,
} from '@toolcare/domain';
import type { Prisma, PrismaClient, UserStatus } from '@toolcare/db';
import { writeAuditLog } from './audit';
import { issueActivationToken, requestPasswordReset, sendActivationEmail } from './auth-service';
import { getDb } from './db';
import { AppError } from './route-guard';
import { revokeAllUserSessions } from './session';

/**
 * Admin user management service (AUTHENTICATION_AUTHORIZATION.md §2.4, C-05, AC-ADM-01..07).
 *
 * Security guarantees enforced here (never in UI only):
 * - Password hashes and encrypted MFA secrets are NEVER included in any returned DTO.
 * - Users cannot change their own role, suspend themselves, or delete themselves.
 * - ADMIN cannot create, assign, or modify a SUPER_ADMIN account.
 * - The last active SUPER_ADMIN cannot be demoted, suspended, or soft-deleted (plus DB trigger).
 */

export interface SafeUserDto {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly fullName: string;
  readonly status: UserStatus;
  readonly role: RoleName;
  readonly departmentId: string | null;
  readonly departmentName: string | null;
  readonly mfaEnabled: boolean;
  readonly mfaEnforcedByAdmin: boolean;
  readonly failedLoginCount: number;
  readonly lockCount: number;
  readonly lockedUntil: string | null;
  readonly lastLoginAt: string | null;
  readonly deletedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

const SAFE_USER_INCLUDE = {
  role: { select: { name: true } },
  department: { select: { name: true } },
} satisfies Prisma.UserInclude;

type UserWithRelations = Prisma.UserGetPayload<{ include: typeof SAFE_USER_INCLUDE }>;

export function toSafeUserDto(user: UserWithRelations): SafeUserDto {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    fullName: user.fullName,
    status: user.status,
    role: user.role.name as RoleName,
    departmentId: user.departmentId,
    departmentName: user.department?.name ?? null,
    mfaEnabled: user.mfaEnabled,
    mfaEnforcedByAdmin: user.mfaEnforcedByAdmin,
    failedLoginCount: user.failedLoginCount,
    lockCount: user.lockCount,
    lockedUntil: user.lockedUntil?.toISOString() ?? null,
    lastLoginAt: user.lastLoginAt?.toISOString() ?? null,
    deletedAt: user.deletedAt?.toISOString() ?? null,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

async function assertNotLastActiveSuperAdmin(
  tx: Prisma.TransactionClient,
  targetUserId: string,
): Promise<void> {
  const superRole = await tx.role.findUnique({ where: { name: 'SUPER_ADMIN' } });
  if (!superRole) return;
  const remaining = await tx.user.count({
    where: {
      roleId: superRole.id,
      status: 'ACTIVE',
      deletedAt: null,
      id: { not: targetUserId },
    },
  });
  if (remaining === 0) {
    throw new AppError('CONFLICT', [
      { field: 'user', issue: 'cannot_remove_last_active_super_admin' },
    ]);
  }
}

export async function listUsers(
  params: {
    page: number;
    pageSize: number;
    search?: string;
    status?: UserStatus;
    role?: RoleName;
    departmentId?: string;
  },
  options: { db?: PrismaClient } = {},
): Promise<{ data: SafeUserDto[]; total: number }> {
  const db = options.db ?? getDb();
  const where: Prisma.UserWhereInput = {
    ...(params.status ? { status: params.status } : {}),
    ...(params.departmentId ? { departmentId: params.departmentId } : {}),
    ...(params.role ? { role: { name: params.role } } : {}),
    ...(params.search
      ? {
          OR: [
            { fullName: { contains: params.search, mode: 'insensitive' } },
            { email: { contains: params.search, mode: 'insensitive' } },
            { username: { contains: params.search, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  const [rows, total] = await Promise.all([
    db.user.findMany({
      where,
      include: SAFE_USER_INCLUDE,
      orderBy: [{ deletedAt: 'asc' }, { fullName: 'asc' }],
      skip: (params.page - 1) * params.pageSize,
      take: params.pageSize,
    }),
    db.user.count({ where }),
  ]);

  return { data: rows.map(toSafeUserDto), total };
}

export async function getUserById(
  id: string,
  options: { db?: PrismaClient } = {},
): Promise<SafeUserDto> {
  const db = options.db ?? getDb();
  const user = await db.user.findUnique({ where: { id }, include: SAFE_USER_INCLUDE });
  if (!user) throw new AppError('NOT_FOUND');
  return toSafeUserDto(user);
}

export async function createUserAccount(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  input: {
    username: string;
    email: string;
    fullName: string;
    role: RoleName;
    departmentId?: string | null;
  },
  options: { db?: PrismaClient } = {},
): Promise<{ user: SafeUserDto; activationTokenForTests?: string }> {
  if (!canAssignRole(actor.role, input.role)) {
    throw new AppError('FORBIDDEN');
  }

  const db = options.db ?? getDb();
  const username = input.username.trim().toLowerCase();
  const email = input.email.trim().toLowerCase();

  const existing = await db.user.findFirst({
    where: { OR: [{ username }, { email }] },
  });
  if (existing) {
    throw new AppError('CONFLICT', [
      { field: existing.email === email ? 'email' : 'username', issue: 'already_exists' },
    ]);
  }

  const roleRow = await db.role.findUnique({ where: { name: input.role } });
  if (!roleRow) throw new AppError('VALIDATION_FAILED', [{ field: 'role', issue: 'unknown_role' }]);

  if (input.departmentId) {
    const dept = await db.department.findFirst({
      where: { id: input.departmentId, deletedAt: null },
    });
    if (!dept) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'departmentId', issue: 'not_found' }]);
    }
  }

  const created = await db.$transaction(async (tx) => {
    const user = await tx.user.create({
      data: {
        id: newUuidV7(),
        username,
        email,
        fullName: input.fullName.trim(),
        status: 'PENDING',
        roleId: roleRow.id,
        departmentId: input.departmentId ?? null,
      },
      include: SAFE_USER_INCLUDE,
    });
    const rawToken = await issueActivationToken(tx, user.id);
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'USER_CREATED',
      entityType: 'user',
      entityId: user.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        username,
        email,
        fullName: user.fullName,
        role: input.role,
        departmentId: user.departmentId,
      },
    });
    return { user, rawToken };
  });

  await sendActivationEmail(created.user.email, created.user.fullName, created.rawToken);
  return {
    user: toSafeUserDto(created.user),
    ...(process.env.NODE_ENV === 'test' ? { activationTokenForTests: created.rawToken } : {}),
  };
}

export async function updateUserAccount(
  actor: {
    id: string;
    role: RoleName;
    ipAddress: string | null;
    requestId: string;
    recentlyReauthenticated: boolean;
  },
  targetId: string,
  input: { fullName?: string; departmentId?: string | null; role?: RoleName },
  options: { db?: PrismaClient } = {},
): Promise<SafeUserDto> {
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');

  const currentRole = target.role.name as RoleName;
  if (!canModifyUserWithRole(actor.role, currentRole)) {
    throw new AppError('FORBIDDEN');
  }

  const roleChanging = input.role !== undefined && input.role !== currentRole;
  if (roleChanging) {
    if (actor.id === target.id) {
      throw new AppError('FORBIDDEN', [{ field: 'role', issue: 'cannot_change_own_role' }]);
    }
    if (!canAssignRole(actor.role, input.role!)) {
      throw new AppError('FORBIDDEN');
    }
    if (!actor.recentlyReauthenticated) {
      throw new AppError('REAUTH_REQUIRED');
    }
  }

  if (input.departmentId) {
    const dept = await db.department.findFirst({
      where: { id: input.departmentId, deletedAt: null },
    });
    if (!dept) {
      throw new AppError('VALIDATION_FAILED', [{ field: 'departmentId', issue: 'not_found' }]);
    }
  }

  const updated = await db.$transaction(async (tx) => {
    let nextRoleId = target.roleId;
    if (roleChanging && input.role) {
      if (currentRole === 'SUPER_ADMIN' && target.status === 'ACTIVE') {
        await assertNotLastActiveSuperAdmin(tx, target.id);
      }
      const nextRole = await tx.role.findUnique({ where: { name: input.role } });
      if (!nextRole) {
        throw new AppError('VALIDATION_FAILED', [{ field: 'role', issue: 'unknown_role' }]);
      }
      nextRoleId = nextRole.id;
    }

    const row = await tx.user.update({
      where: { id: target.id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
        ...(input.departmentId !== undefined ? { departmentId: input.departmentId } : {}),
        ...(roleChanging ? { roleId: nextRoleId } : {}),
      },
      include: SAFE_USER_INCLUDE,
    });

    if (roleChanging) {
      // Privilege change revokes existing sessions so fresh permissions/MFA rules take effect.
      await revokeAllUserSessions(tx, target.id);
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'ROLE_CHANGED',
        entityType: 'user',
        entityId: target.id,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: { oldRole: currentRole, newRole: input.role },
      });
    } else {
      await writeAuditLog(tx, {
        actorUserId: actor.id,
        action: 'USER_UPDATED',
        entityType: 'user',
        entityId: target.id,
        ipAddress: actor.ipAddress,
        requestId: actor.requestId,
        summary: {
          oldFullName: target.fullName,
          newFullName: row.fullName,
          oldDepartmentId: target.departmentId,
          newDepartmentId: row.departmentId,
        },
      });
    }

    return row;
  });

  return toSafeUserDto(updated);
}

export async function suspendUserAccount(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  targetId: string,
  options: { db?: PrismaClient } = {},
): Promise<SafeUserDto> {
  if (actor.id === targetId) {
    throw new AppError('FORBIDDEN', [{ field: 'user', issue: 'cannot_suspend_self' }]);
  }
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');

  const currentRole = target.role.name as RoleName;
  if (!canModifyUserWithRole(actor.role, currentRole)) {
    throw new AppError('FORBIDDEN');
  }

  const updated = await db.$transaction(async (tx) => {
    if (currentRole === 'SUPER_ADMIN' && target.status === 'ACTIVE') {
      await assertNotLastActiveSuperAdmin(tx, target.id);
    }
    const row = await tx.user.update({
      where: { id: target.id },
      data: { status: 'SUSPENDED' },
      include: SAFE_USER_INCLUDE,
    });
    await revokeAllUserSessions(tx, target.id);
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'USER_SUSPENDED',
      entityType: 'user',
      entityId: target.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { oldStatus: target.status, newStatus: 'SUSPENDED' },
    });
    return row;
  });
  return toSafeUserDto(updated);
}

export async function activateUserByAdmin(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  targetId: string,
  options: { db?: PrismaClient } = {},
): Promise<SafeUserDto> {
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');

  if (!canModifyUserWithRole(actor.role, target.role.name as RoleName)) {
    throw new AppError('FORBIDDEN');
  }
  if (!target.passwordHash) {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'user_must_complete_activation' }]);
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.user.update({
      where: { id: target.id },
      data: { status: 'ACTIVE', failedLoginCount: 0, lockCount: 0, lockedUntil: null },
      include: SAFE_USER_INCLUDE,
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'USER_ACTIVATED',
      entityType: 'user',
      entityId: target.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { oldStatus: target.status, newStatus: 'ACTIVE' },
    });
    return row;
  });
  return toSafeUserDto(updated);
}

export async function unlockUserAccount(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  targetId: string,
  options: { db?: PrismaClient } = {},
): Promise<SafeUserDto> {
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');

  if (!canModifyUserWithRole(actor.role, target.role.name as RoleName)) {
    throw new AppError('FORBIDDEN');
  }

  const updated = await db.$transaction(async (tx) => {
    const row = await tx.user.update({
      where: { id: target.id },
      data: { failedLoginCount: 0, lockCount: 0, lockedUntil: null },
      include: SAFE_USER_INCLUDE,
    });
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'USER_UNLOCKED',
      entityType: 'user',
      entityId: target.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
    });
    return row;
  });
  return toSafeUserDto(updated);
}

export async function softDeleteUserAccount(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  targetId: string,
  options: { db?: PrismaClient } = {},
): Promise<SafeUserDto> {
  if (actor.id === targetId) {
    throw new AppError('FORBIDDEN', [{ field: 'user', issue: 'cannot_delete_self' }]);
  }
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');

  const currentRole = target.role.name as RoleName;
  if (!canModifyUserWithRole(actor.role, currentRole)) {
    throw new AppError('FORBIDDEN');
  }

  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    if (currentRole === 'SUPER_ADMIN' && target.status === 'ACTIVE') {
      await assertNotLastActiveSuperAdmin(tx, target.id);
    }
    const row = await tx.user.update({
      where: { id: target.id },
      data: { status: 'DEACTIVATED', deletedAt: now },
      include: SAFE_USER_INCLUDE,
    });
    await revokeAllUserSessions(tx, target.id, now);
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'USER_DELETED',
      entityType: 'user',
      entityId: target.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { oldStatus: target.status, newStatus: 'DEACTIVATED' },
    });
    return row;
  });
  return toSafeUserDto(updated);
}

export async function adminRevokeUserSessions(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  targetId: string,
  options: { db?: PrismaClient } = {},
): Promise<number> {
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');

  if (!canModifyUserWithRole(actor.role, target.role.name as RoleName)) {
    throw new AppError('FORBIDDEN');
  }

  return db.$transaction(async (tx) => {
    const count = await revokeAllUserSessions(tx, target.id);
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'SESSIONS_REVOKED',
      entityType: 'user',
      entityId: target.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { revokedCount: count },
    });
    return count;
  });
}

export async function adminTriggerPasswordReset(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  targetId: string,
  options: { db?: PrismaClient } = {},
): Promise<{ rawTokenForTests?: string }> {
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');
  if (!canModifyUserWithRole(actor.role, target.role.name as RoleName)) {
    throw new AppError('FORBIDDEN');
  }
  if (target.status !== 'ACTIVE') {
    throw new AppError('CONFLICT', [{ field: 'status', issue: 'user_not_active' }]);
  }
  const result = await requestPasswordReset(
    { email: target.email, ipAddress: actor.ipAddress, requestId: actor.requestId },
    { db },
  );
  await db.$transaction(async (tx) => {
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'PASSWORD_RESET_SENT_BY_ADMIN',
      entityType: 'user',
      entityId: target.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: { targetStatus: target.status },
    });
  });
  return result;
}

export async function enforceUserMfaPolicy(
  actor: { id: string; role: RoleName; ipAddress: string | null; requestId: string },
  targetId: string,
  enforced: boolean,
  options: { db?: PrismaClient } = {},
): Promise<SafeUserDto> {
  const db = options.db ?? getDb();
  const target = await db.user.findUnique({ where: { id: targetId }, include: SAFE_USER_INCLUDE });
  if (!target || target.deletedAt !== null) throw new AppError('NOT_FOUND');

  const currentRole = target.role.name as RoleName;
  if (!canModifyUserWithRole(actor.role, currentRole)) {
    throw new AppError('FORBIDDEN');
  }
  if (!enforced && isMandatoryMfaRole(currentRole)) {
    throw new AppError('CONFLICT', [{ field: 'mfa', issue: 'mandatory_for_role' }]);
  }

  const now = new Date();
  const updated = await db.$transaction(async (tx) => {
    const row = await tx.user.update({
      where: { id: target.id },
      data: { mfaEnforcedByAdmin: enforced },
      include: SAFE_USER_INCLUDE,
    });
    if (enforced && !target.mfaEnabled) {
      // Force active sessions to re-authenticate and enroll MFA immediately.
      await revokeAllUserSessions(tx, target.id, now);
    }
    await writeAuditLog(tx, {
      actorUserId: actor.id,
      action: 'MFA_POLICY_UPDATED',
      entityType: 'user',
      entityId: target.id,
      ipAddress: actor.ipAddress,
      requestId: actor.requestId,
      summary: {
        previousEnforced: target.mfaEnforcedByAdmin,
        enforcedByAdmin: enforced,
      },
    });
    return row;
  });

  return toSafeUserDto(updated);
}
