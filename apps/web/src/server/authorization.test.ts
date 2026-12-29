import { describe, expect, it } from 'vitest';
import {
  assertEquipmentScope,
  assertRequestedDepartmentAllowed,
  equipmentScopeWhere,
  isEquipmentInScope,
  resolveActorScope,
} from './authorization';
import { AppError } from './route-guard';

describe('department & object-level authorization (F-012)', () => {
  it('grants global cross-department scope to central oversight and metrology roles', () => {
    for (const role of ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'] as const) {
      const scope = resolveActorScope({ id: 'u1', role, departmentId: 'dept-a' });
      expect(scope.kind).toBe('GLOBAL');
      expect(isEquipmentInScope(scope, { departmentId: 'dept-b' })).toBe(true);
      expect(equipmentScopeWhere(scope)).toBeUndefined();
    }
  });

  it('isolates department-bound technicians and viewers while allowing owner/custodian object grants', () => {
    const scope = resolveActorScope({ id: 'tech-1', role: 'TECHNICIAN', departmentId: 'dept-a' });
    expect(scope.kind).toBe('DEPARTMENT');

    expect(isEquipmentInScope(scope, { departmentId: 'dept-a' })).toBe(true);
    expect(isEquipmentInScope(scope, { departmentId: 'dept-b' })).toBe(false);
    expect(isEquipmentInScope(scope, { departmentId: 'dept-b', ownerUserId: 'tech-1' })).toBe(true);
    expect(isEquipmentInScope(scope, { departmentId: 'dept-b', custodianUserId: 'tech-1' })).toBe(
      true,
    );

    expect(() => assertEquipmentScope(scope, { departmentId: 'dept-b' })).toThrow(AppError);
    expect(() => assertRequestedDepartmentAllowed(scope, 'dept-b')).toThrow(AppError);
    expect(() => assertRequestedDepartmentAllowed(scope, 'dept-a')).not.toThrow();
  });
});
