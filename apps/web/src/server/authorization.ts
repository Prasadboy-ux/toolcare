import type { Prisma } from '@toolcare/db';
import type { RoleName } from '@toolcare/domain';
import { AppError } from './route-guard';
import type { AuthenticatedSession } from './session';

/**
 * Department and object-level authorization helpers (F-012).
 *
 * - Enterprise/quality oversight roles (`SUPER_ADMIN`, `ADMIN`, `QA_MANAGER`, `QA_ENGINEER`)
 *   hold cross-department metrological/governance visibility.
 * - Department-assigned operational roles (`TECHNICIAN`, `VIEWER` when bound to a department)
 *   are isolated to their department unless explicitly named `ownerUserId` or `custodianUserId`
 *   on the target equipment or creator/responsible party on the target record.
 */
export type ActorAccessScope =
  | {
      readonly kind: 'GLOBAL';
      readonly actorId: string;
      readonly role: RoleName;
    }
  | {
      readonly kind: 'DEPARTMENT';
      readonly actorId: string;
      readonly role: RoleName;
      readonly departmentId: string;
    };

const CROSS_DEPARTMENT_ROLES = new Set<RoleName>([
  'SUPER_ADMIN',
  'ADMIN',
  'QA_MANAGER',
  'QA_ENGINEER',
]);

export function resolveActorScope(user: {
  readonly id: string;
  readonly role: RoleName;
  readonly departmentId: string | null;
}): ActorAccessScope {
  if (CROSS_DEPARTMENT_ROLES.has(user.role) || !user.departmentId) {
    return {
      kind: 'GLOBAL',
      actorId: user.id,
      role: user.role,
    };
  }
  return {
    kind: 'DEPARTMENT',
    actorId: user.id,
    role: user.role,
    departmentId: user.departmentId,
  };
}

export interface ScopedAuditActor {
  readonly id: string;
  readonly ipAddress: string | null;
  readonly requestId: string;
  readonly role: RoleName;
  readonly departmentId: string | null;
}

export function scopedActor(
  session: AuthenticatedSession,
  ipAddress: string | null,
  requestId: string,
): ScopedAuditActor {
  return {
    id: session.user.id,
    role: session.user.role,
    departmentId: session.user.departmentId,
    ipAddress,
    requestId,
  };
}

export function scopeFromActor(actor: {
  readonly id: string;
  readonly role?: RoleName;
  readonly departmentId?: string | null;
}): ActorAccessScope | undefined {
  if (!actor.role) return undefined;
  return resolveActorScope({
    id: actor.id,
    role: actor.role,
    departmentId: actor.departmentId ?? null,
  });
}

export function actorScopeFromSession(session: AuthenticatedSession): ActorAccessScope {
  return resolveActorScope(session.user);
}

export function isEquipmentInScope(
  scope: ActorAccessScope | undefined,
  equipment: {
    readonly departmentId: string;
    readonly ownerUserId?: string | null;
    readonly custodianUserId?: string | null;
  },
): boolean {
  if (!scope || scope.kind === 'GLOBAL') return true;
  return (
    equipment.departmentId === scope.departmentId ||
    equipment.ownerUserId === scope.actorId ||
    equipment.custodianUserId === scope.actorId
  );
}

export function assertEquipmentScope(
  scope: ActorAccessScope | undefined,
  equipment: {
    readonly departmentId: string;
    readonly ownerUserId?: string | null;
    readonly custodianUserId?: string | null;
  },
): void {
  if (!isEquipmentInScope(scope, equipment)) {
    throw new AppError('FORBIDDEN', [
      { field: 'department', issue: 'cross_department_access_denied' },
    ]);
  }
}

export function assertRequestedDepartmentAllowed(
  scope: ActorAccessScope | undefined,
  requestedDepartmentId?: string | null,
): void {
  if (
    scope?.kind === 'DEPARTMENT' &&
    requestedDepartmentId &&
    requestedDepartmentId !== scope.departmentId
  ) {
    throw new AppError('FORBIDDEN', [
      { field: 'departmentId', issue: 'cross_department_access_denied' },
    ]);
  }
}

export function equipmentScopeWhere(
  scope: ActorAccessScope | undefined,
): Prisma.EquipmentWhereInput | undefined {
  if (!scope || scope.kind === 'GLOBAL') return undefined;
  return {
    OR: [
      { departmentId: scope.departmentId },
      { ownerUserId: scope.actorId },
      { custodianUserId: scope.actorId },
    ],
  };
}

export function nonconformityScopeWhere(
  scope: ActorAccessScope | undefined,
): Prisma.NonconformityWhereInput | undefined {
  if (!scope || scope.kind === 'GLOBAL') return undefined;
  return {
    OR: [
      { equipmentId: null, openedByUserId: scope.actorId },
      { openedByUserId: scope.actorId },
      {
        equipment: {
          OR: [
            { departmentId: scope.departmentId },
            { ownerUserId: scope.actorId },
            { custodianUserId: scope.actorId },
          ],
        },
      },
    ],
  };
}

export function assertNonconformityScope(
  scope: ActorAccessScope | undefined,
  nc: {
    readonly openedByUserId: string;
    readonly equipment?: {
      readonly departmentId: string;
      readonly ownerUserId?: string | null;
      readonly custodianUserId?: string | null;
    } | null;
  },
): void {
  if (!scope || scope.kind === 'GLOBAL') return;
  if (
    nc.openedByUserId === scope.actorId ||
    (nc.equipment && isEquipmentInScope(scope, nc.equipment))
  ) {
    return;
  }
  throw new AppError('FORBIDDEN', [
    { field: 'department', issue: 'cross_department_access_denied' },
  ]);
}
