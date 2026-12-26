# ToolCare — Design Specification

## 1. Application Shell
- Left sidebar (navy) with grouped navigation: Overview, Equipment, Calibration, Maintenance, Investigations, Documents, Reports, Administration (admin roles only).
- Top bar: global search (equipment code or name), notifications bell, user menu (profile, logout, logout all).
- Content area with page title, breadcrumbs for deep pages, and primary action on the right.

## 2. Breakpoints
| Name | Width | Layout |
|------|-------|--------|
| Mobile | < 768 px | Sidebar becomes bottom sheet menu; tables become stacked cards |
| Tablet | 768 to 1199 px | Collapsible sidebar (icons) |
| Desktop | ≥ 1200 px | Full sidebar, multi-column layouts |

## 3. Key Screen Layouts
### Equipment list
- Filter bar: search, status, department, category, location.
- Table columns: Code, Name, Department, Location, Status, Last calibration, Next due.
- Row click opens detail.
- Mobile: card list with code, name, status and next due.

### Equipment detail
- Header: code, name, status badge, primary action "Record calibration".
- Tabs: Overview, Calibration, Maintenance, Investigations, Certificates, History.
- Restriction banner when CONDITIONAL_RESTRICTED_USE is active.
- Out-of-service banner when status is OUT_OF_SERVICE.

### Calibration form
- Single column form, grouped sections: Event, Result, Certificate, Next due.
- Selecting FAIL or CONDITIONAL shows required fields inline and explains the consequence before saving.

### Investigation view
- Timeline of steps, containment notes, affected references, decision panel (visible to QA_MANAGER/ADMIN only).

### Admin users
- Table with status and role; detail page with activity tab; sensitive action dialogs require re-authentication step.

## 4. Interaction Rules
- Saving a result that changes status shows a confirmation summary of the status change.
- Unsaved changes prompt before navigating away.
- Long lists use server-side pagination.
- Loading states use skeletons for tables and spinners for actions.

## 5. Empty, Error and Offline States
- Empty states include a single next action.
- Network errors show a retry button and keep entered data in the form.
- When the server is unreachable, status values are marked "not refreshed" rather than shown as current.

## 6. Performance Budget
- First meaningful content under 2.5 s on a typical office connection (measured in testing).
- Initial JavaScript bundle under 250 KB gzipped for the authenticated shell (target, to be measured).

## 7. Internationalization Readiness
All strings in a message catalog from the start, even though V1 ships English.
