# ToolCare V2 — Calibration Workflow & Equipment Lifecycle Specification

> **Purpose:** Documents the implemented end-to-end equipment lifecycle, ILAC G24:2022 calibration interval advisory engine, configurable 12-stage calibration execution pipeline, and bulk planning schedules.

---

## 1. Equipment Master Lifecycle & QR Identification (ISO Clause 6.4)

- **Extended Equipment Attributes ([20261227140000_v2_iso17025_enterprise_qms/migration.sql](file:///d:/learning/tool-care/packages/db/prisma/migrations/20261227140000_v2_iso17025_enterprise_qms/migration.sql#L59-L68), [20261227150000_v2_qms_extensions/migration.sql](file:///d:/learning/tool-care/packages/db/prisma/migrations/20261227150000_v2_qms_extensions/migration.sql#L9-L14)):**
  - Range specification (`measurement_range`, `range_min`, `range_max`, `measurement_unit`), `resolution`, `accuracy_spec`, `custodian_user_id`, `purchase_date`, `usage_intensity`, `risk_level`, `calibration_workflow_mode`, `interval_justification`, `ilac_g24_review_date`, `retired_at`, `retirement_reason`.
- **QR Identification Label ([equipment-qr-label.tsx](file:///d:/learning/tool-care/apps/web/src/components/equipment/equipment-qr-label.tsx), `GET /api/v1/equipment/[id]/label`):**
  - Renders deterministic SVG matrix paths via `qrcode@1.5.4` (`QRCode.create`) pointing to the equipment's canonical URL (`equipmentCode`, serial, custody metadata) with downloadable SVG and print label controls.
- **Controlled Retirement (`POST /api/v1/equipment/[id]/retire`):**
  - Requires `equipment:update` permission + step-up re-authentication, preserving historical calibration, observation, and certificate records read-only while marking retirement rationale.

---

## 2. Configurable 12-Stage Calibration Workflow (`CALIBRATION_STAGES`)

Implemented in [traceability.ts](file:///d:/learning/tool-care/packages/domain/src/traceability.ts) and [calibration-workflow-service.ts](file:///d:/learning/tool-care/apps/web/src/server/calibration-workflow-service.ts) with three workflow modes (`CALIBRATION_WORKFLOW_MODES`): **`OUTSOURCED`**, **`INTERNAL_CALIBRATION`**, and **`HYBRID`**.

1. `REQUESTED` — Service/calibration request submitted (`calibration_requests`) with acceptance criteria (`Clause 7.1`).
2. `REQUEST_REVIEWED` — Technical review verifies method applicability (`procedure_doc_id`), range, and provider scope.
3. `EQUIPMENT_PREPARED` — Pre-dispatch / pre-lab intake condition & protection logged (`Clause 7.4`).
4. `DISPATCHED_OR_IN_LAB` — Vendor dispatch tracking reference or internal bench transfer logged (`OUTSOURCED` vs `INTERNAL_CALIBRATION`).
5. `CALIBRATION_PERFORMED` — Technical calibration executed with operator, environmental conditions, and observations (`measurement_observations`, `Clause 7.5`).
6. `CERTIFICATE_RECEIVED` — External/internal certificate (`certificates`) uploaded/linked with magic-byte & SHA-256 check (`Clause 7.8`).
7. `TECHNICAL_REVIEWED` — Reviewer verifies calculations, traceability warnings, and uncertainty linkage (`Clause 7.6`).
8. `ACCEPTANCE_EVALUATED` — As-found/as-left tolerance evaluation against decision rule (`OOT` triggers quarantine + Nonconformity, `Clause 7.10`).
9. `APPROVED` — Authorized supervisor approval recorded (`approval_records`, step-up reauth when configured).
10. `RELEASED` — Equipment explicitly released for operational service (never auto-released on certificate upload!).
11. `HISTORY_UPDATED` — Immutable calibration record linked; equipment history synchronized.
12. `NEXT_SCHEDULED` — Next calibration due date calculated from verified result (`computeNextDueDate`) and configured equipment interval.

- **Validation:** `ISO-02` integration test confirms out-of-order stage skips fail cleanly with `400`/`409` while valid sequential transitions update `stage_history` atomically with audit trail entries.

---

## 3. ILAC G24:2022 Calibration Interval Review & Bulk Planning

- **Configurable Interval Advisory ([ilac-g24-advisor.tsx](file:///d:/learning/tool-care/apps/web/src/components/equipment/ilac-g24-advisor.tsx), `evaluateIlacG24Interval()`):**
  - ToolCare never imposes one global calibration interval. Per-equipment `calibrationIntervalDays` is evaluated against historical PASS/FAIL/OOT rate, stability/drift observations, `usageIntensity`, and `riskLevel`, persisting auditable recommendations (`SHORTEN`, `MAINTAIN`, `EXTEND`) into `interval_reviews` (`POST /api/v1/equipment/[id]/ilac-g24`).
- **Schedule Dashboard & Bulk Planning (`/calibrations/due`, [due-schedule-table.tsx](file:///d:/learning/tool-care/apps/web/src/components/calibrations/due-schedule-table.tsx), `POST /api/v1/calibrations/bulk-schedule`):**
  - Supports `14`/`30`/`60`/`90`-day due horizon filters, department/search filters, Table vs Monthly Timeline views, CSV export, and multi-select bulk creation of `calibration_requests`.
- **Intermediate Checks (`intermediate_checks`, `POST /api/v1/calibrations/intermediate-checks`):**
  - Tracks periodic verification against reference standards (`driftValue <= toleranceLimit`) per ISO/IEC 17025 Clause `7.7` with append-only DB triggers (`v2-qms-guards` verified).
