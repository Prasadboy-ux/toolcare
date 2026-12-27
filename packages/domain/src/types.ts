/**
 * Shared TypeScript domain primitives, branded identifiers, compile-time DTO safety guards,
 * open-redirect URL sanitization, and ISO/IEC 17025:2017 canonical enumerations.
 */

declare const BRAND_SYMBOL: unique symbol;

/** Nominal brand helper preventing accidental mixing of structurally identical primitives. */
export type Brand<T, B extends string> = T & { readonly [BRAND_SYMBOL]: B };

export type UuidString = Brand<string, 'UuidString'>;
export type IsoDateString = Brand<string, 'IsoDateString'>;
export type Sha256Hex = Brand<string, 'Sha256Hex'>;

/** Compile-time type equality assertion helper used in domain tests. */
export type AssertEqual<T, U> =
  (<G>() => G extends T ? 1 : 2) extends <G>() => G extends U ? 1 : 2 ? true : false;

/** Recursive read-only marker for immutable domain specifications and fixtures. */
export type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends readonly (infer U)[]
    ? readonly DeepReadonly<U>[]
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;

/** Field-name patterns that must never cross API DTO boundaries. */
export type SensitiveFieldName =
  | `${string}Hash`
  | `${string}Encrypted`
  | `${string}Secret`
  | `${string}Token`
  | 'password'
  | 'mfaSecret'
  | 'recoveryCodes'
  | 'sessionToken';

/** Compile-time sanitizer stripping any sensitive credential/secret keys from serialized DTOs. */
export type SafeDto<T> = T extends readonly (infer U)[]
  ? readonly SafeDto<U>[]
  : T extends Date
    ? string
    : T extends object
      ? { [K in keyof T as K extends SensitiveFieldName ? never : K]: SafeDto<T[K]> }
      : T;

/** Requires at least one key from `Keys` to be defined on partial update payloads. */
export type RequireAtLeastOne<T, Keys extends keyof T = keyof T> = Pick<T, Exclude<keyof T, Keys>> &
  {
    [K in Keys]-?: Required<Pick<T, K>> & Partial<Pick<T, Exclude<Keys, K>>>;
  }[Keys];

/** Discriminated domain operation result avoiding ambiguous null/exception overloading. */
export type DomainResult<
  T,
  E extends { readonly code: string; readonly message: string } = {
    readonly code: string;
    readonly message: string;
  },
> = { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: E };

const SHA256_REGEX = /^[a-f0-9]{64}$/i;

export function isSha256Hex(value: string): value is Sha256Hex {
  return SHA256_REGEX.test(value);
}

export function asSha256Hex(value: string): Sha256Hex {
  const normalized = value.trim().toLowerCase();
  if (!isSha256Hex(normalized)) {
    throw new Error('Expected a 64-character hexadecimal SHA-256 digest');
  }
  return normalized as Sha256Hex;
}

export interface SanitizeRedirectOptions {
  readonly fallback?: string;
  readonly allowApi?: boolean;
}

function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * Normalizes and validates user-supplied post-login / return-to redirect targets.
 * Blocks protocol-relative URLs (`//evil.com`), backslash tricks (`/\evil.com`),
 * external origins, encoded slashes hiding schemes, and API routes by default.
 */
export function sanitizeRedirectPath(
  raw: string | null | undefined,
  options: SanitizeRedirectOptions = {},
): string {
  const fallback = options.fallback ?? '/';
  if (typeof raw !== 'string') return fallback;
  const trimmed = raw.trim();
  if (trimmed.length === 0 || hasControlChars(trimmed)) {
    return fallback;
  }
  if (!trimmed.startsWith('/') || trimmed.startsWith('//') || trimmed.includes('\\')) {
    return fallback;
  }
  // Decode single percent-encoding checks to catch `/%2f` protocol-relative bypasses.
  try {
    const decodedPrefix = decodeURIComponent(trimmed.slice(0, 12));
    if (decodedPrefix.startsWith('//') || decodedPrefix.includes('\\')) {
      return fallback;
    }
  } catch {
    return fallback;
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed, 'https://toolcare.invalid');
  } catch {
    return fallback;
  }
  if (parsed.origin !== 'https://toolcare.invalid') {
    return fallback;
  }
  const normalized = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (!normalized.startsWith('/') || normalized.startsWith('//')) {
    return fallback;
  }
  if (!options.allowApi && (normalized === '/api' || normalized.startsWith('/api/'))) {
    return fallback;
  }
  return normalized;
}

export const ISO_COMPLIANCE_STATUSES = [
  'NOT_APPLICABLE',
  'NOT_IMPLEMENTED',
  'PARTIALLY_IMPLEMENTED',
  'IMPLEMENTED',
  'EVIDENCE_PENDING',
  'VERIFIED',
  'REQUIRES_REVIEW',
] as const;

export type IsoComplianceStatus = (typeof ISO_COMPLIANCE_STATUSES)[number];

export const ISO_APPLICABILITY_MODES = ['APPLICABLE', 'NOT_APPLICABLE'] as const;
export type IsoApplicabilityMode = (typeof ISO_APPLICABILITY_MODES)[number];

export const CALIBRATION_WORKFLOW_MODES = ['OUTSOURCED', 'INTERNAL_CALIBRATION', 'HYBRID'] as const;

export type CalibrationWorkflowMode = (typeof CALIBRATION_WORKFLOW_MODES)[number];

export const CALIBRATION_STAGES = [
  'REQUESTED',
  'REQUEST_REVIEWED',
  'EQUIPMENT_PREPARED',
  'DISPATCHED_OR_IN_LAB',
  'CALIBRATION_PERFORMED',
  'CERTIFICATE_RECEIVED',
  'TECHNICAL_REVIEWED',
  'ACCEPTANCE_EVALUATED',
  'APPROVED',
  'RELEASED',
  'HISTORY_UPDATED',
  'NEXT_SCHEDULED',
] as const;

export type CalibrationStage = (typeof CALIBRATION_STAGES)[number];

export const CALIBRATION_STAGE_LABELS: Readonly<Record<CalibrationStage, string>> = {
  REQUESTED: '1. Calibration Request',
  REQUEST_REVIEWED: '2. Request Review',
  EQUIPMENT_PREPARED: '3. Equipment Preparation',
  DISPATCHED_OR_IN_LAB: '4. Dispatch / Internal Lab Intake',
  CALIBRATION_PERFORMED: '5. Calibration Performed',
  CERTIFICATE_RECEIVED: '6. Certificate / Result Received',
  TECHNICAL_REVIEWED: '7. Technical Review',
  ACCEPTANCE_EVALUATED: '8. Acceptance Evaluation',
  APPROVED: '9. Authorized Approval',
  RELEASED: '10. Equipment Release',
  HISTORY_UPDATED: '11. History Updated',
  NEXT_SCHEDULED: '12. Next Calibration Scheduled',
};

export const TRACEABILITY_VERIFICATION_STATUSES = [
  'VERIFIED',
  'PENDING',
  'WARNING',
  'INVALID',
  'MISSING',
] as const;

export type TraceabilityVerificationStatus = (typeof TRACEABILITY_VERIFICATION_STATUSES)[number];

export const UNCERTAINTY_COMPONENT_TYPES = ['TYPE_A', 'TYPE_B'] as const;
export type UncertaintyComponentType = (typeof UNCERTAINTY_COMPONENT_TYPES)[number];

export const PROBABILITY_DISTRIBUTIONS = [
  'NORMAL',
  'RECTANGULAR',
  'TRIANGULAR',
  'U_SHAPED',
  'LOG_NORMAL',
  'STUDENT_T',
] as const;

export type ProbabilityDistribution = (typeof PROBABILITY_DISTRIBUTIONS)[number];

export const NONCONFORMITY_STATUSES = [
  'OPEN',
  'CONTAINMENT',
  'IMPACT_ASSESSMENT',
  'CAPA_ASSIGNED',
  'EFFECTIVENESS_CHECK',
  'PENDING_RELEASE',
  'CLOSED',
] as const;

export type NonconformityStatus = (typeof NONCONFORMITY_STATUSES)[number];

export const CAPA_STATUSES = [
  'OPEN',
  'IN_PROGRESS',
  'IMPLEMENTED',
  'VERIFIED_EFFECTIVE',
  'INEFFECTIVE',
  'CLOSED',
] as const;

export type CapaStatus = (typeof CAPA_STATUSES)[number];

export const COMPLAINT_STATUSES = [
  'RECEIVED',
  'INVESTIGATING',
  'RESPONSE_SENT',
  'RESOLVED',
  'CLOSED',
] as const;

export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

export const CONTROLLED_DOC_TYPES = [
  'SOP',
  'WORK_INSTRUCTION',
  'CALIBRATION_PROCEDURE',
  'CALIBRATION_CERTIFICATE',
  'EQUIPMENT_SPEC',
  'SUPPLIER_ACCREDITATION',
  'TRAINING_RECORD',
  'INTERNAL_AUDIT_RECORD',
  'POLICY',
  'FORM',
] as const;

export type ControlledDocType = (typeof CONTROLLED_DOC_TYPES)[number];

export const DOCUMENT_REVISION_STATUSES = ['DRAFT', 'IN_REVIEW', 'APPROVED', 'OBSOLETE'] as const;

export type DocumentRevisionStatus = (typeof DOCUMENT_REVISION_STATUSES)[number];

export const RISK_STATUSES = ['IDENTIFIED', 'MITIGATING', 'MONITORED', 'CLOSED'] as const;
export type RiskStatus = (typeof RISK_STATUSES)[number];

export const INTERNAL_AUDIT_STATUSES = [
  'PLANNED',
  'IN_PROGRESS',
  'FINDINGS_OPEN',
  'COMPLETED',
] as const;

export type InternalAuditStatus = (typeof INTERNAL_AUDIT_STATUSES)[number];

export const MANAGEMENT_REVIEW_STATUSES = ['PLANNED', 'HELD', 'ACTIONS_OPEN', 'CLOSED'] as const;
export type ManagementReviewStatus = (typeof MANAGEMENT_REVIEW_STATUSES)[number];

export const SUPPLIER_QUALIFICATION_STATUSES = [
  'PENDING',
  'QUALIFIED',
  'CONDITIONAL',
  'SUSPENDED',
  'DISQUALIFIED',
] as const;

export type SupplierQualificationStatus = (typeof SUPPLIER_QUALIFICATION_STATUSES)[number];

export type IsoSectionKey =
  | 'overview'
  | 'equipment'
  | 'calibrations'
  | 'schedule'
  | 'traceability'
  | 'uncertainty'
  | 'suppliers'
  | 'competency'
  | 'environment'
  | 'nonconformities'
  | 'documents'
  | 'compliance'
  | 'audits'
  | 'management_review'
  | 'reports'
  | 'admin';

export interface IsoClauseDefinition {
  readonly standardId: 'ISO/IEC 17025';
  readonly editionYear: '2017';
  readonly clauseNumber: string;
  readonly parentClause: string;
  readonly requirementTitle: string;
  readonly module: IsoSectionKey;
  readonly defaultApplicability: IsoApplicabilityMode;
  readonly expectedEvidenceSummary: string;
}

/**
 * Structured ISO/IEC 17025:2017 clause index for evidence mapping and gap tracking.
 * Uses concise domain paraphrasing only — never copyrighted standard text.
 */
export const ISO_17025_CLAUSE_CATALOG: readonly IsoClauseDefinition[] = [
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '4.1',
    parentClause: '4',
    requirementTitle: 'Impartiality commitment, conflict-of-interest and risk review',
    module: 'compliance',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Signed conflict-of-interest declarations, impartiality risk entries and periodic management review sign-offs.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '4.2',
    parentClause: '4',
    requirementTitle: 'Confidentiality controls and access governance',
    module: 'documents',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'RBAC policy enforcement, confidential document flags, confidentiality acknowledgments and security audit logs.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '5',
    parentClause: '5',
    requirementTitle: 'Laboratory organizational structure, authorities and defined activity scope',
    module: 'compliance',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Laboratory profile, designated management roles, scope of calibration/measurement activities and org records.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '6.2',
    parentClause: '6',
    requirementTitle: 'Personnel qualifications, competency, training and activity authorization',
    module: 'competency',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Qualification records, training effectiveness evaluations, competency matrix and time-bound task authorizations.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '6.3',
    parentClause: '6',
    requirementTitle: 'Facilities, environmental limits monitoring and excursion records',
    module: 'environment',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Configured temperature/humidity bounds, monitored zone logs, monitoring instrument links and excursion alerts.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '6.4',
    parentClause: '6',
    requirementTitle: 'Equipment identification, maintenance, calibration and status control',
    module: 'equipment',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Equipment master register, serial/asset IDs, interval justification, maintenance history and calibration certificates.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '6.5',
    parentClause: '6',
    requirementTitle: 'Metrological traceability chain to SI / national reference standards',
    module: 'traceability',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Linked calibration events, provider accreditation status, reference standard certificates and verified traceability trees.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '6.6',
    parentClause: '6',
    requirementTitle:
      'External calibration supplier qualification, scope and performance monitoring',
    module: 'suppliers',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Qualified supplier register, verified accreditation scopes, service records and periodic supplier re-evaluations.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.1',
    parentClause: '7',
    requirementTitle: 'Review of calibration requests, acceptance criteria and method capability',
    module: 'calibrations',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Calibration request review records, customer/range specifications and documented pre-execution approval.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.2',
    parentClause: '7',
    requirementTitle:
      'Selection, verification and validation of calibration methods and procedures',
    module: 'documents',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Approved calibration procedure documents with revision history, method verification records and change logs.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.3',
    parentClause: '7',
    requirementTitle: 'Sampling plans and traceability when sampling applies',
    module: 'calibrations',
    defaultApplicability: 'NOT_APPLICABLE',
    expectedEvidenceSummary:
      'Sampling procedure references, sampler authorization and traceability notes where sampling is performed.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.4',
    parentClause: '7',
    requirementTitle: 'Handling, protection, storage and return of calibration items',
    module: 'calibrations',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Equipment preparation/intake condition logs, location custody history and dispatch/release sign-offs.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.5',
    parentClause: '7',
    requirementTitle:
      'Immutable technical records, original observations and controlled amendments',
    module: 'calibrations',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Append-only calibration records with date, operator, environment, results and supersede amendment chains.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.6',
    parentClause: '7',
    requirementTitle: 'Evaluation and documentation of measurement uncertainty budgets',
    module: 'uncertainty',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Approved uncertainty budgets containing Type A/B inputs, distributions, DOF, Student-t k and expanded uncertainty.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.7',
    parentClause: '7',
    requirementTitle: 'Ongoing validity monitoring and intermediate equipment checks',
    module: 'calibrations',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Intermediate verification records, reference check tolerances, trend data and out-of-control escalations.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.8',
    parentClause: '7',
    requirementTitle: 'Calibration result reporting, conformity statements and authorized review',
    module: 'reports',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Authorized calibration certificates/reports linking uncertainty, environmental conditions, decision rules and revisions.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.9',
    parentClause: '7',
    requirementTitle: 'Customer complaint intake, impartial investigation and resolution',
    module: 'nonconformities',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Complaint register entries, independent investigation outcomes, response dates and closure approvals.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.10',
    parentClause: '7',
    requirementTitle:
      'Nonconforming work containment, impact assessment and equipment release control',
    module: 'nonconformities',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Nonconformity records, restricted equipment status, historical measurement impact evaluations and release approvals.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '7.11',
    parentClause: '7',
    requirementTitle:
      'Control of laboratory data, system security, backups and validation evidence',
    module: 'admin',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'RBAC/MFA controls, immutable security audit trails, automated tests and verified backup/restore logs.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.2',
    parentClause: '8',
    requirementTitle: 'Laboratory quality management system policies and objectives',
    module: 'documents',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Approved management policy documents, quality objectives and evidence of organization-wide communication.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.3',
    parentClause: '8',
    requirementTitle: 'Controlled document approval, versioning and obsolete record prevention',
    module: 'documents',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Document register with immutable approved revisions, SHA-256 checksums, distribution and obsolescence controls.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.4',
    parentClause: '8',
    requirementTitle: 'Record identification, retention, protection and integrity preservation',
    module: 'documents',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Database retention policies, append-only audit/calibration triggers and protected certificate archives.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.5',
    parentClause: '8',
    requirementTitle: 'Risk and opportunity identification, mitigation planning and tracking',
    module: 'audits',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Risk register entries with likelihood/impact scoring, mitigation owners and effectiveness reviews.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.6',
    parentClause: '8',
    requirementTitle: 'Continual improvement actions and operational feedback evaluation',
    module: 'management_review',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Improvement proposals linked to audits, CAPAs, environmental trends and management review actions.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.7',
    parentClause: '8',
    requirementTitle: 'Corrective action workflow (CAPA), root cause and effectiveness review',
    module: 'nonconformities',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Root cause analyses, corrective action assignments, implementation verification and effectiveness sign-offs.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.8',
    parentClause: '8',
    requirementTitle: 'Planned internal audit program, findings and closure verification',
    module: 'audits',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Annual internal audit schedules, scope/clause checklists, independent auditor records and verified findings.',
  },
  {
    standardId: 'ISO/IEC 17025',
    editionYear: '2017',
    clauseNumber: '8.9',
    parentClause: '8',
    requirementTitle: 'Periodic management reviews of suitability, adequacy and effectiveness',
    module: 'management_review',
    defaultApplicability: 'APPLICABLE',
    expectedEvidenceSummary:
      'Management review records covering audit results, NC/CAPA trends, competency, supplier performance and resource actions.',
  },
] as const;
