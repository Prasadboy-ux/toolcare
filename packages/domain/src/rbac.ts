import type { AssertEqual } from './types';
export type { AssertEqual };

/**
 * Role-based access control model (AUTHENTICATION_AUTHORIZATION.md section 2.1–2.4 + resolved
 * owner decisions C-02, C-03, C-05 in IMPLEMENTATION_NOTES.md) extended with ToolCare V2
 * enterprise admin security and ISO/IEC 17025:2017 resource permissions.
 *
 * Uses template-literal and mapped types so adding a role or permission without defining every
 * cell of the matrix is a compile-time error.
 */

export const ROLES = [
  'SUPER_ADMIN',
  'ADMIN',
  'QA_MANAGER',
  'QA_ENGINEER',
  'TECHNICIAN',
  'VIEWER',
] as const;

export type RoleName = (typeof ROLES)[number];

/** Resource → allowed action union. Template-literal types derive every `Permission` string. */
export interface ResourceActionMap {
  user:
    | 'read'
    | 'create'
    | 'update'
    | 'suspend'
    | 'delete'
    | 'unlock'
    | 'revoke_sessions'
    | 'reset_password'
    | 'enforce_mfa';
  role: 'assign_super_admin' | 'assign_other';
  security: 'read' | 'manage_sessions';
  system: 'read' | 'backup';
  department: 'read' | 'manage';
  location: 'read' | 'manage';
  category: 'read' | 'manage';
  equipment: 'read' | 'create' | 'update' | 'delete' | 'export';
  calibration: 'read' | 'record' | 'correct' | 'schedule';
  investigation: 'read' | 'update' | 'decide';
  maintenance: 'read' | 'create' | 'update' | 'complete';
  certificate: 'read' | 'upload' | 'delete';
  compliance: 'read' | 'update' | 'verify';
  traceability: 'read' | 'manage' | 'verify';
  uncertainty: 'read' | 'create' | 'approve';
  supplier: 'read' | 'manage' | 'qualify';
  competency: 'read' | 'manage' | 'authorize';
  environment: 'read' | 'record' | 'manage';
  nonconformity: 'read' | 'create' | 'update' | 'approve_release';
  document: 'read' | 'create' | 'approve' | 'obsolete';
  governance: 'read' | 'manage' | 'approve';
  dashboard: 'read';
  audit: 'read' | 'export';
  notification: 'read' | 'test';
  settings: 'read' | 'update';
}

export type Permission = {
  [R in keyof ResourceActionMap]: `${R}:${ResourceActionMap[R]}`;
}[keyof ResourceActionMap];

export type RoleMatrixRow = Readonly<Record<RoleName, boolean>>;

const row = (...allowed: readonly RoleName[]): RoleMatrixRow => {
  const set = new Set<RoleName>(allowed);
  return {
    SUPER_ADMIN: set.has('SUPER_ADMIN'),
    ADMIN: set.has('ADMIN'),
    QA_MANAGER: set.has('QA_MANAGER'),
    QA_ENGINEER: set.has('QA_ENGINEER'),
    TECHNICIAN: set.has('TECHNICIAN'),
    VIEWER: set.has('VIEWER'),
  };
};

const ALL: readonly RoleName[] = ROLES;
const ADMINS: readonly RoleName[] = ['SUPER_ADMIN', 'ADMIN'];
const SUPER_ONLY: readonly RoleName[] = ['SUPER_ADMIN'];
const QA_LEAD_UP: readonly RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER'];
const QA_UP: readonly RoleName[] = ['SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER'];
const TECH_UP: readonly RoleName[] = [
  'SUPER_ADMIN',
  'ADMIN',
  'QA_MANAGER',
  'QA_ENGINEER',
  'TECHNICIAN',
];

/**
 * Single source of truth for permissions. Mirrors AUTHENTICATION_AUTHORIZATION.md section 2.2
 * and the conservative additions recorded in IMPLEMENTATION_NOTES.md (C-02, C-03, C-05).
 */
export const PERMISSION_MATRIX: Readonly<Record<Permission, RoleMatrixRow>> = {
  // User & role administration
  'user:read': row(...ADMINS),
  'user:create': row(...ADMINS),
  'user:update': row(...ADMINS),
  'user:suspend': row(...ADMINS),
  'user:delete': row(...SUPER_ONLY),
  'user:unlock': row(...ADMINS),
  'user:revoke_sessions': row(...ADMINS),
  'user:reset_password': row(...ADMINS),
  'user:enforce_mfa': row(...ADMINS),
  'role:assign_super_admin': row(...SUPER_ONLY),
  'role:assign_other': row(...ADMINS),
  'security:read': row(...ADMINS),
  'security:manage_sessions': row(...ADMINS),
  'system:read': row(...ADMINS),
  'system:backup': row(...SUPER_ONLY),

  // Master data (C-03, C-11)
  'department:read': row(...ALL),
  'department:manage': row(...QA_LEAD_UP),
  'location:read': row(...ALL),
  'location:manage': row(...QA_LEAD_UP),
  'category:read': row(...ALL),
  'category:manage': row(...QA_LEAD_UP),

  // Equipment (C-02: VIEWER allowed to export; TECHNICIAN denied — confirmed intentional)
  'equipment:read': row(...ALL),
  'equipment:create': row(...QA_UP),
  'equipment:update': row(...QA_UP),
  'equipment:delete': row(...QA_LEAD_UP),
  'equipment:export': row('SUPER_ADMIN', 'ADMIN', 'QA_MANAGER', 'QA_ENGINEER', 'VIEWER'),

  // Calibration
  'calibration:read': row(...ALL),
  'calibration:record': row(...QA_UP),
  'calibration:correct': row(...QA_LEAD_UP),
  'calibration:schedule': row(...QA_UP),

  // Investigations (C-03, D-11)
  'investigation:read': row(...QA_UP),
  'investigation:update': row(...QA_UP),
  'investigation:decide': row(...QA_LEAD_UP),

  // Maintenance
  'maintenance:read': row(...ALL),
  'maintenance:create': row(...TECH_UP),
  'maintenance:update': row(...TECH_UP),
  'maintenance:complete': row(...TECH_UP),

  // Certificates
  'certificate:read': row(...ALL),
  'certificate:upload': row(...TECH_UP),
  'certificate:delete': row(...QA_LEAD_UP),

  // ISO/IEC 17025:2017 Modules
  'compliance:read': row(...ALL),
  'compliance:update': row(...QA_UP),
  'compliance:verify': row(...QA_LEAD_UP),
  'traceability:read': row(...ALL),
  'traceability:manage': row(...QA_UP),
  'traceability:verify': row(...QA_LEAD_UP),
  'uncertainty:read': row(...ALL),
  'uncertainty:create': row(...QA_UP),
  'uncertainty:approve': row(...QA_LEAD_UP),
  'supplier:read': row(...ALL),
  'supplier:manage': row(...QA_UP),
  'supplier:qualify': row(...QA_LEAD_UP),
  'competency:read': row(...ALL),
  'competency:manage': row(...QA_LEAD_UP),
  'competency:authorize': row(...QA_LEAD_UP),
  'environment:read': row(...ALL),
  'environment:record': row(...TECH_UP),
  'environment:manage': row(...QA_LEAD_UP),
  'nonconformity:read': row(...ALL),
  'nonconformity:create': row(...TECH_UP),
  'nonconformity:update': row(...QA_UP),
  'nonconformity:approve_release': row(...QA_LEAD_UP),
  'document:read': row(...ALL),
  'document:create': row(...QA_UP),
  'document:approve': row(...QA_LEAD_UP),
  'document:obsolete': row(...QA_LEAD_UP),
  'governance:read': row(...ALL),
  'governance:manage': row(...QA_UP),
  'governance:approve': row(...QA_LEAD_UP),

  // Dashboard, Audit, Notifications, Settings
  'dashboard:read': row(...ALL),
  'audit:read': row(...ADMINS),
  'audit:export': row(...SUPER_ONLY),
  'notification:read': row(...ALL),
  'notification:test': row(...ADMINS),
  'settings:read': row(...ADMINS),
  'settings:update': row(...ADMINS),
};

export const ALL_PERMISSIONS = Object.keys(PERMISSION_MATRIX) as readonly Permission[];

/** Permissions whose sensitive actions require recent re-authentication (AUTH section 2.5). */
export const MANDATORY_MFA_ROLES: readonly RoleName[] = ADMINS;

export function isMandatoryMfaRole(role: RoleName): boolean {
  return MANDATORY_MFA_ROLES.includes(role);
}

export function isRoleName(value: string): value is RoleName {
  return (ROLES as readonly string[]).includes(value);
}

export function hasPermission(role: RoleName, permission: Permission): boolean {
  return PERMISSION_MATRIX[permission][role];
}

export function permissionsForRole(role: RoleName): readonly Permission[] {
  return ALL_PERMISSIONS.filter((permission) => hasPermission(role, permission));
}

/**
 * Privilege-escalation guard (AUTH section 2.4):
 * - ADMIN cannot create, assign, or modify a SUPER_ADMIN account.
 * - Only SUPER_ADMIN and ADMIN manage user accounts.
 */
export function canAssignRole(actorRole: RoleName, targetRole: RoleName): boolean {
  if (targetRole === 'SUPER_ADMIN') {
    return hasPermission(actorRole, 'role:assign_super_admin');
  }
  return hasPermission(actorRole, 'role:assign_other');
}

export function canModifyUserWithRole(actorRole: RoleName, targetCurrentRole: RoleName): boolean {
  if (targetCurrentRole === 'SUPER_ADMIN') {
    return actorRole === 'SUPER_ADMIN';
  }
  return actorRole === 'SUPER_ADMIN' || actorRole === 'ADMIN';
}

export const ROLE_LABELS: Readonly<Record<RoleName, string>> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Admin',
  QA_MANAGER: 'QA Manager',
  QA_ENGINEER: 'QA Engineer',
  TECHNICIAN: 'Technician',
  VIEWER: 'Viewer',
};

export const PERMISSION_DESCRIPTIONS: Readonly<Record<Permission, string>> = {
  'user:read': 'View user accounts',
  'user:create': 'Create user accounts',
  'user:update': 'Update user accounts',
  'user:suspend': 'Suspend user accounts',
  'user:delete': 'Soft-delete user accounts',
  'user:unlock': 'Unlock locked user accounts',
  'user:revoke_sessions': 'Revoke user sessions',
  'user:reset_password': 'Initiate password reset for another user',
  'user:enforce_mfa': 'Enforce MFA requirements on user accounts',
  'role:assign_super_admin': 'Assign the SUPER_ADMIN role',
  'role:assign_other': 'Assign non-SUPER_ADMIN roles',
  'security:read': 'View security monitoring telemetry and alerts',
  'security:manage_sessions': 'Inspect and revoke active system sessions',
  'system:read': 'View system health, backup and maintenance status',
  'system:backup': 'Manage system maintenance and backup checks',
  'department:read': 'View departments',
  'department:manage': 'Create, update and delete departments',
  'location:read': 'View locations',
  'location:manage': 'Create, update and delete locations',
  'category:read': 'View equipment categories',
  'category:manage': 'Create, update and delete equipment categories',
  'equipment:read': 'View equipment register',
  'equipment:create': 'Register equipment',
  'equipment:update': 'Update equipment master data',
  'equipment:delete': 'Soft-delete equipment',
  'equipment:export': 'Export equipment and schedule CSVs',
  'calibration:read': 'View calibration records and schedule',
  'calibration:record': 'Record calibration events',
  'calibration:correct': 'Supersede calibration records',
  'calibration:schedule': 'Schedule upcoming calibrations',
  'investigation:read': 'View investigations',
  'investigation:update': 'Update investigation containment and references',
  'investigation:decide': 'Decide investigations and release out-of-service equipment',
  'maintenance:read': 'View maintenance records',
  'maintenance:create': 'Create maintenance records',
  'maintenance:update': 'Update open maintenance records',
  'maintenance:complete': 'Complete maintenance records',
  'certificate:read': 'List and download certificates',
  'certificate:upload': 'Upload certificates',
  'certificate:delete': 'Logically withdraw certificates',
  'compliance:read': 'View ISO/IEC 17025 clause register and evidence',
  'compliance:update': 'Update ISO/IEC 17025 applicability and evidence links',
  'compliance:verify': 'Verify and approve ISO/IEC 17025 clause readiness',
  'traceability:read': 'View metrological traceability chains and trees',
  'traceability:manage': 'Manage reference standards and traceability links',
  'traceability:verify': 'Verify metrological traceability chain completeness',
  'uncertainty:read': 'View measurement uncertainty budgets',
  'uncertainty:create': 'Create and calculate uncertainty budgets',
  'uncertainty:approve': 'Review and approve measurement uncertainty budgets',
  'supplier:read': 'View calibration providers and accreditation scopes',
  'supplier:manage': 'Manage external calibration providers and scopes',
  'supplier:qualify': 'Qualify or suspend external calibration suppliers',
  'competency:read': 'View personnel competency and authorization matrix',
  'competency:manage': 'Manage personnel training and competency assessments',
  'competency:authorize': 'Authorize or revoke personnel activity permissions',
  'environment:read': 'View environmental monitoring zones and excursion logs',
  'environment:record': 'Record environmental temperature and humidity logs',
  'environment:manage': 'Configure environmental zones and excursion thresholds',
  'nonconformity:read': 'View nonconformities, complaints and CAPA records',
  'nonconformity:create': 'Log nonconforming work or customer complaints',
  'nonconformity:update': 'Investigate nonconformities, assess impact and assign CAPAs',
  'nonconformity:approve_release': 'Approve CAPA effectiveness and release restricted equipment',
  'document:read': 'View controlled QMS documents and active revisions',
  'document:create': 'Draft and submit controlled document revisions',
  'document:approve': 'Approve controlled document revisions',
  'document:obsolete': 'Mark controlled documents or revisions obsolete',
  'governance:read': 'View risks, internal audits, management reviews and impartiality records',
  'governance:manage': 'Manage risks, internal audit findings and impartiality reviews',
  'governance:approve': 'Approve internal audits and management reviews',
  'dashboard:read': 'View dashboard metrics',
  'audit:read': 'View audit logs',
  'audit:export': 'Export audit logs to CSV',
  'notification:read': 'View own notifications',
  'notification:test': 'Send a test notification email to self',
  'settings:read': 'View company settings',
  'settings:update': 'Update company settings',
};
