import {
  ALL_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  ROLES,
  ROLE_LABELS,
  hasPermission,
  newUuidV7,
  type RoleName,
} from '@toolcare/domain';
import type { PrismaClient } from './generated/prisma/client';

/**
 * Idempotently seeds roles, permissions, role_permissions mappings and default company_settings.
 * Safe to run repeatedly in development and test setups (contains zero sample equipment/users).
 */
export async function seedRbacAndSettings(
  db: PrismaClient,
  companyName: string = 'ToolCare Company',
): Promise<Map<RoleName, string>> {
  const roleIds = new Map<RoleName, string>();
  for (const name of ROLES) {
    const existing = await db.role.findUnique({ where: { name } });
    if (existing) {
      roleIds.set(name, existing.id);
    } else {
      const created = await db.role.create({
        data: { id: newUuidV7(), name, description: ROLE_LABELS[name] },
      });
      roleIds.set(name, created.id);
    }
  }

  const permissionIds = new Map<string, string>();
  for (const code of ALL_PERMISSIONS) {
    const existing = await db.permission.findUnique({ where: { code } });
    if (existing) {
      permissionIds.set(code, existing.id);
    } else {
      const created = await db.permission.create({
        data: { id: newUuidV7(), code, description: PERMISSION_DESCRIPTIONS[code] },
      });
      permissionIds.set(code, created.id);
    }
  }

  for (const roleName of ROLES) {
    const roleId = roleIds.get(roleName)!;
    for (const code of ALL_PERMISSIONS) {
      const permissionId = permissionIds.get(code)!;
      if (hasPermission(roleName, code)) {
        await db.rolePermission.upsert({
          where: { roleId_permissionId: { roleId, permissionId } },
          update: {},
          create: { roleId, permissionId },
        });
      }
    }
  }

  await db.companySettings.upsert({
    where: { id: 1 },
    update: {},
    create: {
      id: 1,
      companyName,
      calibrationDueWindowDays: 14,
      reminderWindowDays: [30, 14, 7],
      requireCertificateOnCalibration: false,
      retentionYears: 7,
      reminderSendHourLocal: 7,
    },
  });

  return roleIds;
}
