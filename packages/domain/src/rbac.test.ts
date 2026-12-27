import { describe, expect, it } from 'vitest';
import {
  ALL_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  ROLES,
  ROLE_LABELS,
  canAssignRole,
  canModifyUserWithRole,
  hasPermission,
  isMandatoryMfaRole,
  isRoleName,
  permissionsForRole,
  type AssertEqual,
  type PERMISSION_MATRIX,
  type Permission,
} from './rbac';

// Compile-time check: every declared permission exists in the matrix and vice versa.
type MatrixKeys = keyof typeof PERMISSION_MATRIX;
const _exhaustiveKeys: AssertEqual<MatrixKeys, Permission> = true;
void _exhaustiveKeys;

describe('RBAC permission matrix (AUTHENTICATION_AUTHORIZATION.md §2.2 + C-02/C-03/C-05)', () => {
  it('defines labels and descriptions for every role and permission', () => {
    expect(Object.keys(ROLE_LABELS).sort()).toEqual([...ROLES].sort());
    expect(Object.keys(PERMISSION_DESCRIPTIONS).sort()).toEqual([...ALL_PERMISSIONS].sort());
  });

  const expected: Record<Permission, readonly (typeof ROLES)[number][]> = {
    'user:read': ['SUPER_ADMIN', 'ADMIN'],
    'user:create': ['SUPER_ADMIN', 'ADMIN'],
    'user:update': ['SUPER_ADMIN', 'ADMIN'],
    'user:suspend': ['SUPER_ADMIN', 'ADMIN'],
    'user:delete': ['SUPER_ADMIN'],
    'user:unlock': ['SUPER_ADMIN', 'ADMIN'],
    'user:revoke_sessions': ['SUPER_ADMIN', 'ADMIN'],
    'user:reset_password': ['SUPER_ADMIN', 'ADMIN'],
    'user:enforce_mfa': ['SUPER_ADMIN', 'ADMIN'],
    'role:assign_super_admin': ['SUPER_ADMIN'],
    'role:assign_other': ['SUPER_ADMIN', 'ADMIN'],
    'security:read': ['SUPER_ADMIN', 'ADMIN'],
    'security:manage_sessions': ['SUPER_ADMIN', 'ADMIN'],
    'system:read': ['SUPER_ADMIN', 'ADMIN'],
    'system:backup': ['SUPER_ADMIN'],
    'department:read': ROLES,
    'department:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'location:read': ROLES,
    'location:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'category:read': ROLES,
    'category:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'equipment:read': ROLES,
    'equipment:create': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'equipment:update': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'equipment:delete': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'equipment:export': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'VIEWER'],
    'calibration:read': ROLES,
    'calibration:record': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'calibration:correct': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'calibration:schedule': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'investigation:read': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'investigation:update': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'investigation:decide': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'maintenance:read': ROLES,
    'maintenance:create': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'TECHNICIAN'],
    'maintenance:update': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'TECHNICIAN'],
    'maintenance:complete': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'TECHNICIAN'],
    'certificate:read': ROLES,
    'certificate:upload': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'TECHNICIAN'],
    'certificate:delete': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'compliance:read': ROLES,
    'compliance:update': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'compliance:verify': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'traceability:read': ROLES,
    'traceability:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'traceability:verify': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'uncertainty:read': ROLES,
    'uncertainty:create': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'uncertainty:approve': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'supplier:read': ROLES,
    'supplier:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'supplier:qualify': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'competency:read': ROLES,
    'competency:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'competency:authorize': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'environment:read': ROLES,
    'environment:record': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'TECHNICIAN'],
    'environment:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'nonconformity:read': ROLES,
    'nonconformity:create': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'TECHNICIAN'],
    'nonconformity:update': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'nonconformity:approve_release': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'document:read': ROLES,
    'document:create': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'document:approve': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'document:obsolete': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'governance:read': ROLES,
    'governance:manage': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'],
    'governance:approve': ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'],
    'dashboard:read': ROLES,
    'audit:read': ['SUPER_ADMIN', 'ADMIN'],
    'audit:export': ['SUPER_ADMIN'],
    'notification:read': ROLES,
    'notification:test': ['SUPER_ADMIN', 'ADMIN'],
    'settings:read': ['SUPER_ADMIN', 'ADMIN'],
    'settings:update': ['SUPER_ADMIN', 'ADMIN'],
  };

  for (const permission of ALL_PERMISSIONS) {
    for (const role of ROLES) {
      const allow = expected[permission].includes(role);
      it(`${permission} for ${role} -> ${allow ? 'ALLOW' : 'DENY'}`, () => {
        expect(hasPermission(role, permission)).toBe(allow);
      });
    }
  }

  it('matches C-02 explicitly: VIEWER exports equipment, TECHNICIAN does not', () => {
    expect(hasPermission('VIEWER', 'equipment:export')).toBe(true);
    expect(hasPermission('TECHNICIAN', 'equipment:export')).toBe(false);
  });

  it('returns the exact filtered permission list for each role', () => {
    expect(permissionsForRole('SUPER_ADMIN')).toHaveLength(ALL_PERMISSIONS.length);
    expect(permissionsForRole('VIEWER')).not.toContain('certificate:upload');
    expect(permissionsForRole('VIEWER')).toContain('equipment:export');
  });

  it('identifies mandatory MFA roles (D-03)', () => {
    expect(isMandatoryMfaRole('SUPER_ADMIN')).toBe(true);
    expect(isMandatoryMfaRole('ADMIN')).toBe(true);
    expect(isMandatoryMfaRole('QA_MANAGER')).toBe(false);
    expect(isMandatoryMfaRole('QA_ENGINEER')).toBe(false);
    expect(isMandatoryMfaRole('TECHNICIAN')).toBe(false);
    expect(isMandatoryMfaRole('VIEWER')).toBe(false);
  });

  it('guards role names and privilege escalation rules (AUTH §2.4)', () => {
    expect(isRoleName('ADMIN')).toBe(true);
    expect(isRoleName('ROOT')).toBe(false);

    expect(canAssignRole('ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(canAssignRole('ADMIN', 'QA_MANAGER')).toBe(true);
    expect(canAssignRole('SUPER_ADMIN', 'SUPER_ADMIN')).toBe(true);
    expect(canAssignRole('QA_MANAGER', 'VIEWER')).toBe(false);

    expect(canModifyUserWithRole('ADMIN', 'SUPER_ADMIN')).toBe(false);
    expect(canModifyUserWithRole('ADMIN', 'VIEWER')).toBe(true);
    expect(canModifyUserWithRole('SUPER_ADMIN', 'SUPER_ADMIN')).toBe(true);
    expect(canModifyUserWithRole('QA_MANAGER', 'VIEWER')).toBe(false);
  });
});
