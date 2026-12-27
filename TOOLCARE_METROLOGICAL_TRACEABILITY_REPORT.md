# ToolCare V2 — Metrological Traceability Report

> **Conformance Integrity Principle:** Uploading a PDF calibration certificate never establishes metrological traceability on its own. ToolCare V2 decomposes traceability into explicit relational links, validates every tier automatically via `evaluateTraceabilityChain()` ([traceability.ts](file:///d:/learning/tool-care/packages/domain/src/traceability.ts#L68-L160)), and flags broken or unverified evidence chains prominently in both the API and Traceability Tree UI ([traceability-client.tsx](file:///d:/learning/tool-care/apps/web/src/components/v2/traceability-client.tsx)).

---

## 1. Relational Traceability Chain Architecture (ISO Clause 6.5 & 6.6)

```
Equipment (equipment)
  └─ CalibrationRecord (calibration_records)
       ├─ CalibrationProvider (calibration_providers + provider_accreditation_scopes)
       ├─ CalibrationCertificate (certificates — SHA-256 + private storage)
       └─ TraceabilityLink (traceability_links)
            ├─ ReferenceStandard (reference_standards)
            │    └─ calibratedByProvider / equipmentId / expiresOn
            ├─ parentLinkId (multi-tier chain traversal with cycle guard)
            └─ nmiTraceabilityRef / siEvidenceRef (SI / NMI evidence reference)
```

Every traceability link preserves reference IDs, calibration date, certificate validity, provider qualification & accreditation status, CMC capability bounds (`min_range`, `max_range`, `unit`, `cmc_uncertainty`), reference standard expiry, SI evidence references, and reviewer sign-off (`verified_by_user_id`, `verified_at`).

---

## 2. Automated Chain Verification Diagnostics (`TraceabilityIssueCode`)

Implemented in [traceability.ts](file:///d:/learning/tool-care/packages/domain/src/traceability.ts#L13-L29) and surfaced by [traceability-service.ts](file:///d:/learning/tool-care/apps/web/src/server/traceability-service.ts):

| Diagnostic Code                  | Severity            | Trigger Condition Checked                                                                                     |
| -------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------- |
| `MISSING_CERTIFICATE`            | `ERROR`             | Linked calibration event has no associated certificate (`hasCertificate === false`)                           |
| `CERTIFICATE_WITHDRAWN`          | `ERROR`             | Linked calibration certificate has been withdrawn (`certificateWithdrawn === true`)                           |
| `MISSING_PROVIDER`               | `WARNING`           | No calibration provider linked (prompts internal traceability documentation review)                           |
| `UNQUALIFIED_PROVIDER`           | `ERROR` / `WARNING` | Provider `qualificationStatus` is `DISQUALIFIED`/`SUSPENDED` (`ERROR`) or `PENDING`/`CONDITIONAL` (`WARNING`) |
| `EXPIRED_PROVIDER_ACCREDITATION` | `ERROR`             | Provider `accreditedUntilIso` predates calibration date or validity horizon                                   |
| `OUTSIDE_ACCREDITED_SCOPE`       | `ERROR`             | Required quantity or measurement range falls outside active `provider_accreditation_scopes`                   |
| `MISSING_REFERENCE_STANDARD`     | `WARNING`           | Traceability link omits `ReferenceStandard` reference                                                         |
| `EXPIRED_REFERENCE_STANDARD`     | `ERROR`             | Reference standard status inactive or `expiresOnIso` expired on calibration date                              |
| `MISSING_SI_EVIDENCE`            | `WARNING`           | Both `nmiTraceabilityRef` and `siEvidenceRef` missing across the chain                                        |
| `CIRCULAR_TRACEABILITY_LINK`     | `ERROR`             | Graph traversal detects cycle across `parentLinkId` pointers                                                  |

---

## 3. Verification Evidence

- **Domain Unit Tests ([traceability.test.ts](file:///d:/learning/tool-care/packages/domain/src/traceability.test.ts)):** `2/2` tests passed (tier cycle detection, missing/withdrawn certificate detection, expired accreditation, out-of-scope rejection).
- **Web Integration Tests ([v2-security-iso.integration.test.ts](file:///d:/learning/tool-care/apps/web/src/server/v2-security-iso.integration.test.ts)):** `ISO-02` (`487ms`) passed — verifies linking calibration records to providers/standards, detecting incomplete/invalid traceability diagnostics automatically, and requiring step-up reauth for supplier qualification changes.
- **Playwright E2E ([v2-enterprise.spec.ts](file:///d:/learning/tool-care/apps/web/e2e/v2-enterprise.spec.ts)):** `/traceability` and `/suppliers` traversed on `375px`, `768px`, and `1280px` viewports with zero `@axe-core/playwright` violations and zero console errors.
