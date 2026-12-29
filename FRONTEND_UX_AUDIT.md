# Frontend UI/UX Audit

**Date:** 2026-12-29  
**Method:** Static code inspection of Next.js pages/components (no live browser run).  
**Scope:** Auth, dashboard, equipment, calibrations, investigations, maintenance, certificates/documents, admin/QMS modules.

## Summary

The UI has a structured admin/app-shell layout, reusable components (status badge, forms, tables, dialogs), and role-aware navigation. However, calibration-critical UX is not fully verified in runtime and some backend capabilities are not surfaced.

## Findings

| ID     | Severity | Area                              | Evidence                                                                        | Issue                                                                                                                                                                                                             | Recommendation                                                                               |
| ------ | -------- | --------------------------------- | ------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| UI-001 | High     | Calibration record form           | `components/calibrations/calibration-form-client.tsx`, calibration API schema   | Form/API previously lacked key ISO technical fields (temp/humidity/uncertainty/decision rule/procedure/provider/request/cert number). API was patched in this audit; UI still needs matching fields and guidance. | Add structured fields with validation/help text; mark method-required fields.                |
| UI-002 | High     | Calibration certificate/reporting | No certificate generation UI/page found; only certificate upload/download flows | Users cannot generate an ISO 17025 calibration certificate from an approved record.                                                                                                                               | Add “Generate certificate draft/approved PDF” flow with preview, approval, revision/reissue. |
| UI-003 | High     | Status clarity                    | `status-badge.tsx`, status engine supports `restricted`                         | Risk that restricted-available equipment appears as plain Available in some views. Needs runtime verification.                                                                                                    | Display explicit “Available (Restricted Use)” badge and restriction text everywhere.         |
| UI-004 | Medium   | Equipment detail/history          | `equipment-detail-client.tsx` (large, not fully runtime-tested)                 | Must confirm timeline shows calibrations, maintenance, status changes, investigations, traceability, certificates in one place.                                                                                   | Add E2E checks for history completeness and export.                                          |
| UI-005 | Medium   | Approval segregation UX           | Investigation decision UI calls reauth endpoint                                 | UI may allow same actor to perform conflicting actions where backend does not block.                                                                                                                              | Hide/disable actions based on segregation rules; explain why.                                |
| UI-006 | Medium   | Error/loading/empty states        | Various clients                                                                 | Not runtime-verified; tables/dialogs may lack consistent empty/error recovery.                                                                                                                                    | Add standard empty/error/loading patterns and test with Playwright.                          |
| UI-007 | Medium   | Accessibility                     | No runtime audit                                                                | Keyboard/focus/labels/contrast not verified.                                                                                                                                                                      | Run axe + keyboard walkthrough; fix form labels, dialog focus traps, table semantics.        |
| UI-008 | Medium   | Responsive/mobile                 | No runtime audit                                                                | Dense admin tables may break on mobile.                                                                                                                                                                           | Verify 360px/768px layouts; provide card/list fallback for critical tables.                  |
| UI-009 | Low      | Navigation clarity                | `nav-config.ts`                                                                 | QMS modules are numerous; users may miss required workflow order.                                                                                                                                                 | Add guided calibration workflow entry points and checklists.                                 |
| UI-010 | Low      | Date/time clarity                 | Domain uses company-local due logic                                             | UI should clearly show timezone/local-date basis for due/overdue.                                                                                                                                                 | Display “Due (company local date)” and timestamp timezone where relevant.                    |

## UX Acceptance Criteria (not fully met)

- Clear distinction of calibrated/due/overdue/quarantined/out-of-service/restricted: **Partially evidenced, not runtime-verified**.
- Traceability/certificate/approval status understandable: **Partial**.
- Draft vs approved record clarity: **Partial** (uncertainty has draft/approved; calibration record approval state not explicit).
- No misleading status conflicts: **Not verified end-to-end**.

## Recommended Next UI Actions

1. Update calibration form to capture ISO technical fields added in backend.
2. Add certificate generation/preview/approval UI.
3. Add restricted-use banner/badge in equipment list/detail/cards.
4. Add Playwright flows for create equipment -> calibrate -> investigate -> decide -> generate certificate.
5. Run accessibility and responsive pass.
