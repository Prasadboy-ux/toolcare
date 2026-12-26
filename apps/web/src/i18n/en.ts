/**
 * Message catalog (DESIGN_SPECIFICATION section 7): every user-facing string lives here so a
 * second language can be added without touching components. V1 ships English only.
 *
 * Copy rules: plain English, consistent verbs (Record, Schedule, Upload, Release), and no claim
 * that the software makes a company compliant or accredited.
 */
export const en = {
  'app.name': 'ToolCare',
  'app.tagline': 'Know your equipment. Control your calibration.',
  'a11y.skipToContent': 'Skip to main content',
  'a11y.primaryNavigation': 'Primary navigation',
  'a11y.openMenu': 'Open menu',
  'a11y.closeMenu': 'Close menu',

  'nav.group.overview': 'Overview',
  'nav.group.equipment': 'Equipment',
  'nav.group.calibration': 'Calibration',
  'nav.group.maintenance': 'Maintenance',
  'nav.group.investigations': 'Investigations',
  'nav.group.documents': 'Documents',
  'nav.group.reports': 'Reports',
  'nav.group.administration': 'Administration',
  'nav.dashboard': 'Dashboard',

  'dashboard.title': 'Dashboard',
  'dashboard.empty.title': 'Figures will appear here',
  'dashboard.empty.body':
    'Every figure on this page is calculated from your equipment and calibration records. It shows up once those records exist.',

  'error.notFound.title': 'Page not found',
  'error.notFound.body': 'The page you asked for does not exist or has moved.',
  'error.forbidden.title': 'You do not have access',
  'error.forbidden.body':
    'Your account does not have permission to open this page. Ask an administrator if you need access.',
  'error.server.title': 'Something went wrong',
  'error.server.body':
    'The request could not be completed. Try again, and contact your administrator if it keeps happening.',
  'error.action.dashboard': 'Go to dashboard',
  'error.action.retry': 'Try again',
} as const;

export type MessageKey = keyof typeof en;
