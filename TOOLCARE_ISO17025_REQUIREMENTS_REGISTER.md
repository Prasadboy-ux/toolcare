# ToolCare V2 — ISO/IEC 17025:2017 Requirements Register

> **Conformance Notice:** This register documents the ISO/IEC 17025:2017 clause model implemented in ToolCare V2 ([types.ts](file:///d:/learning/tool-care/packages/domain/src/types.ts#L322-L625), [seed-core.ts](file:///d:/learning/tool-care/packages/db/src/seed-core.ts), [compliance-service.ts](file:///d:/learning/tool-care/apps/web/src/server/compliance-service.ts)). **Software capability does not establish operational conformity.** In ToolCare, seeded clauses default to `NOT_IMPLEMENTED` (or `NOT_APPLICABLE` for Clause `7.3` until explicitly enabled) and cannot be transitioned to `VERIFIED` without linked evidence (`iso_compliance_evidences`) and authorized `compliance:verify` approval (`ISO-01` test enforced). No copyrighted ISO standard text is reproduced.

---

## 1. Register Data Model & Lifecycle Controls

Each record in `iso_compliance_requirements` tracks:

- `standard_id` (`ISO/IEC 17025`), `edition_year` (`2017`), `clause_number`, `parent_clause`, `requirement_title`
- `applicability` (`APPLICABLE` | `NOT_APPLICABLE`)
- `implementation_status` (`NOT_APPLICABLE`, `NOT_IMPLEMENTED`, `PARTIALLY_IMPLEMENTED`, `IMPLEMENTED`, `EVIDENCE_PENDING`, `VERIFIED`, `REQUIRES_REVIEW`)
- Ownership (`responsible_department_id`, `responsible_user_id`), `supporting_procedure`, `related_records_summary`
- Evidence items (`iso_compliance_evidences` referencing internal records, files, or `document_revision_id` / `certificate_id`)
- Verification & gap tracking (`verification_status`, `verified_by_user_id`, `last_reviewed_at`, `next_review_date`, `gap_description`, `corrective_action_ref`)

---

## 2. Central ISO/IEC 17025:2017 Clause Catalog (`27` Clauses)

| Clause | Requirement Title (Paraphrased Domain Scope)                                    | ToolCare Module     | Default Applicability | Default Seed Status | Expected Evidence Types                                                                                      |
| ------ | ------------------------------------------------------------------------------- | ------------------- | --------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------ |
| `4.1`  | Impartiality commitment, conflict-of-interest and risk review                   | `compliance`        | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Signed COI declarations (`impartiality_records`), impartiality risks, review dates                           |
| `4.2`  | Confidentiality controls and access governance                                  | `documents`         | `APPLICABLE`          | `NOT_IMPLEMENTED`   | RBAC policies, confidential doc flags, signed confidentiality acknowledgments                                |
| `5`    | Laboratory organizational structure, authorities and defined activity scope     | `compliance`        | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Laboratory profile (`laboratories`), org structure summary, accreditation metadata                           |
| `6.2`  | Personnel qualifications, competency, training and activity authorization       | `competency`        | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Competency matrix (`personnel_competencies`), trainings (`training_records`), time-bound authorizations      |
| `6.3`  | Facilities, environmental limits monitoring and excursion records               | `environment`       | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Environmental zones/limits (`environmental_zones`), logs, excursion alerts                                   |
| `6.4`  | Equipment identification, maintenance, calibration and status control           | `equipment`         | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Equipment register, QR labels, ILAC G24 reviews (`interval_reviews`), calibration/maintenance records        |
| `6.5`  | Metrological traceability chain to SI / national reference standards            | `traceability`      | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Linked calibrations, accredited providers, reference standards, SI traceability trees (`traceability_links`) |
| `6.6`  | External calibration supplier qualification, scope and performance monitoring   | `suppliers`         | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Qualified suppliers (`calibration_providers`), CMC scopes (`provider_accreditation_scopes`), re-evaluations  |
| `7.1`  | Review of calibration requests, acceptance criteria and method capability       | `calibrations`      | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Request review logs (`calibration_requests`), range/acceptance review                                        |
| `7.2`  | Selection, verification and validation of calibration methods and procedures    | `documents`         | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Controlled procedure revisions (`controlled_documents`), verification evidence                               |
| `7.3`  | Sampling plans and traceability when sampling applies                           | `calibrations`      | `NOT_APPLICABLE`      | `NOT_APPLICABLE`    | Sampling flags & plans in calibration workflow when enabled                                                  |
| `7.4`  | Handling, protection, storage and return of calibration items                   | `calibrations`      | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Intake condition, storage notes, dispatch/release logs                                                       |
| `7.5`  | Immutable technical records, original observations and controlled amendments    | `calibrations`      | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Append-only calibration records, `measurement_observations`, superseding chains                              |
| `7.6`  | Evaluation and documentation of measurement uncertainty budgets                 | `uncertainty`       | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Approved uncertainty budgets (`uncertainty_budgets`, `uncertainty_components`)                               |
| `7.7`  | Ongoing validity monitoring and intermediate equipment checks                   | `calibrations`      | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Intermediate verification logs (`intermediate_checks`), drift vs tolerance checks                            |
| `7.8`  | Calibration result reporting, conformity statements and authorized review       | `reports`           | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Calibration certs, uncertainty/env links, decision rule notes, authorized sign-offs                          |
| `7.9`  | Customer complaint intake, impartial investigation and resolution               | `nonconformities`   | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Complaints register (`complaints`), investigation & closure approvals                                        |
| `7.10` | Nonconforming work containment, impact assessment and equipment release control | `nonconformities`   | `APPLICABLE`          | `NOT_IMPLEMENTED`   | `nonconformities`, `investigations`, impact assessment, release reauth (`approval_records`)                  |
| `7.11` | Control of laboratory data, system security, backups and validation evidence    | `admin`             | `APPLICABLE`          | `NOT_IMPLEMENTED`   | RBAC, MFA, immutable `audit_logs`, backup/restore drills, automated tests                                    |
| `8.2`  | Laboratory quality management system policies and objectives                    | `documents`         | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Controlled `POLICY` docs & distribution acknowledgments                                                      |
| `8.3`  | Controlled document approval, versioning and obsolete record prevention         | `documents`         | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Approved `document_revisions`, SHA-256 checksums, obsolescence flags                                         |
| `8.4`  | Record identification, retention, protection and integrity preservation         | `documents`         | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Retention config (`company_settings`), DB append-only triggers, private file vault                           |
| `8.5`  | Risk and opportunity identification, mitigation planning and tracking           | `audits`            | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Risk & opportunity entries (`risk_register_entries`), mitigation plans                                       |
| `8.6`  | Continual improvement actions and operational feedback evaluation               | `management_review` | `APPLICABLE`          | `NOT_IMPLEMENTED`   | Improvement decisions tied to audits, CAPAs, and management review                                           |
| `8.7`  | Corrective action workflow (CAPA), root cause and effectiveness review          | `nonconformities`   | `APPLICABLE`          | `NOT_IMPLEMENTED`   | CAPA records (`corrective_actions`), root cause & verified effectiveness checks                              |
| `8.8`  | Planned internal audit program, findings and closure verification               | `audits`            | `APPLICABLE`          | `NOT_IMPLEMENTED`   | `internal_audits` schedule, clause scope, findings & closure sign-offs                                       |
| `8.9`  | Periodic management reviews of suitability, adequacy and effectiveness          | `management_review` | `APPLICABLE`          | `NOT_IMPLEMENTED`   | `management_reviews` agenda inputs/outputs, resource & improvement approvals                                 |
