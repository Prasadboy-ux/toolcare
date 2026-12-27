import type { RoleName } from '@toolcare/domain';

export const ROLE_LABELS: Readonly<Record<RoleName, string>> = {
  SUPER_ADMIN: 'Super Admin',
  ADMIN: 'Administrator',
  QA_MANAGER: 'QA Manager',
  QA_ENGINEER: 'QA Engineer',
  TECHNICIAN: 'Technician',
  VIEWER: 'Viewer',
};
