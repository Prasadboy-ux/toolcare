import {
  ALL_PERMISSIONS,
  ISO_17025_CLAUSE_CATALOG,
  PERMISSION_DESCRIPTIONS,
  ROLES,
  ROLE_LABELS,
  hasPermission,
  newUuidV7,
  type RoleName,
} from '@toolcare/domain';
import type { PrismaClient } from './generated/prisma/client';

/**
 * Idempotently seeds roles, permissions, role_permissions mappings, default company_settings,
 * and the ISO/IEC 17025:2017 clause compliance register.
 * Prunes obsolete role_permissions mappings so RBAC stays exact with PERMISSION_MATRIX.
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
      if (existing.description !== PERMISSION_DESCRIPTIONS[code]) {
        await db.permission.update({
          where: { id: existing.id },
          data: { description: PERMISSION_DESCRIPTIONS[code] },
        });
      }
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
    const allowedPermissionIds: string[] = [];
    for (const code of ALL_PERMISSIONS) {
      const permissionId = permissionIds.get(code)!;
      if (hasPermission(roleName, code)) {
        allowedPermissionIds.push(permissionId);
        await db.rolePermission.upsert({
          where: { roleId_permissionId: { roleId, permissionId } },
          update: {},
          create: { roleId, permissionId },
        });
      }
    }
    await db.rolePermission.deleteMany({
      where: {
        roleId,
        permissionId: { notIn: allowedPermissionIds },
      },
    });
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

  await seedIsoComplianceRegister(db);

  return roleIds;
}

/**
 * Seeds the ISO/IEC 17025:2017 clause compliance register idempotently.
 * IMPORTANT: Clauses start as NOT_IMPLEMENTED (or NOT_APPLICABLE for optional clauses like 7.3)
 * and NEVER start as VERIFIED automatically — evidence and authorized review are required.
 */
export async function seedIsoComplianceRegister(db: PrismaClient): Promise<void> {
  for (const clause of ISO_17025_CLAUSE_CATALOG) {
    await db.isoComplianceRequirement.upsert({
      where: { clauseNumber: clause.clauseNumber },
      update: {
        standardId: clause.standardId,
        editionYear: clause.editionYear,
        parentClause: clause.parentClause,
        requirementTitle: clause.requirementTitle,
      },
      create: {
        id: newUuidV7(),
        standardId: clause.standardId,
        editionYear: clause.editionYear,
        clauseNumber: clause.clauseNumber,
        parentClause: clause.parentClause,
        requirementTitle: clause.requirementTitle,
        applicability: clause.defaultApplicability,
        implementationStatus:
          clause.defaultApplicability === 'NOT_APPLICABLE' ? 'NOT_APPLICABLE' : 'NOT_IMPLEMENTED',
        relatedRecordsSummary: clause.expectedEvidenceSummary.slice(0, 300),
        verificationStatus: 'UNVERIFIED',
        gapDescription: `Pending operational evidence and review (${clause.expectedEvidenceSummary})`,
      },
    });
  }
}
