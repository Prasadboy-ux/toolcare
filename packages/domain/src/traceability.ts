import type {
  CalibrationStage,
  CalibrationWorkflowMode,
  SupplierQualificationStatus,
  TraceabilityVerificationStatus,
} from './types';

/**
 * Pure metrological traceability chain validation, calibration 12-stage workflow transitions,
 * and ILAC G24:2022 interval review advisory calculations.
 */

export type TraceabilityIssueCode =
  | 'MISSING_CERTIFICATE'
  | 'CERTIFICATE_WITHDRAWN'
  | 'MISSING_PROVIDER'
  | 'UNQUALIFIED_PROVIDER'
  | 'EXPIRED_PROVIDER_ACCREDITATION'
  | 'OUTSIDE_ACCREDITED_SCOPE'
  | 'MISSING_REFERENCE_STANDARD'
  | 'EXPIRED_REFERENCE_STANDARD'
  | 'MISSING_SI_EVIDENCE'
  | 'CIRCULAR_TRACEABILITY_LINK';

export interface TraceabilityIssue {
  readonly code: TraceabilityIssueCode;
  readonly severity: 'ERROR' | 'WARNING';
  readonly message: string;
}

export interface TraceabilityLinkNodeInput {
  readonly linkId: string;
  readonly calibrationDateIso: string;
  readonly hasCertificate: boolean;
  readonly certificateWithdrawn: boolean;
  readonly provider: {
    readonly id: string;
    readonly name: string;
    readonly qualificationStatus: SupplierQualificationStatus;
    readonly accreditedUntilIso: string | null;
    readonly scopes: readonly {
      readonly quantityMeasured: string;
      readonly instrumentCategory: string;
      readonly minRange: number | null;
      readonly maxRange: number | null;
      readonly isActive: boolean;
    }[];
  } | null;
  readonly requiredQuantity?: string | null;
  readonly requiredRangeMin?: number | null;
  readonly requiredRangeMax?: number | null;
  readonly referenceStandard: {
    readonly id: string;
    readonly standardCode: string;
    readonly status: string;
    readonly expiresOnIso: string | null;
    readonly nmiTraceabilityRef: string | null;
  } | null;
  readonly siEvidenceRef: string | null;
  readonly parentLinkId: string | null;
}

export interface TraceabilityEvaluationResult {
  readonly status: TraceabilityVerificationStatus;
  readonly issues: readonly TraceabilityIssue[];
}

export function evaluateTraceabilityChain(
  nodesById: ReadonlyMap<string, TraceabilityLinkNodeInput>,
  rootLinkId: string,
): TraceabilityEvaluationResult {
  const issues: TraceabilityIssue[] = [];
  const visited = new Set<string>();
  let currentId: string | null = rootLinkId;

  while (currentId) {
    if (visited.has(currentId)) {
      issues.push({
        code: 'CIRCULAR_TRACEABILITY_LINK',
        severity: 'ERROR',
        message: 'Circular parent reference detected in traceability chain.',
      });
      break;
    }
    visited.add(currentId);
    const node = nodesById.get(currentId);
    if (!node) break;

    if (!node.hasCertificate) {
      issues.push({
        code: 'MISSING_CERTIFICATE',
        severity: 'ERROR',
        message: 'Calibration certificate reference is missing.',
      });
    } else if (node.certificateWithdrawn) {
      issues.push({
        code: 'CERTIFICATE_WITHDRAWN',
        severity: 'ERROR',
        message: 'Linked calibration certificate has been withdrawn.',
      });
    }

    if (!node.provider) {
      issues.push({
        code: 'MISSING_PROVIDER',
        severity: 'WARNING',
        message:
          'No external calibration provider linked; ensure internal traceability is documented.',
      });
    } else {
      if (
        node.provider.qualificationStatus === 'DISQUALIFIED' ||
        node.provider.qualificationStatus === 'SUSPENDED'
      ) {
        issues.push({
          code: 'UNQUALIFIED_PROVIDER',
          severity: 'ERROR',
          message: `Calibration provider "${node.provider.name}" has status ${node.provider.qualificationStatus}.`,
        });
      } else if (node.provider.qualificationStatus !== 'QUALIFIED') {
        issues.push({
          code: 'UNQUALIFIED_PROVIDER',
          severity: 'WARNING',
          message: `Provider "${node.provider.name}" is ${node.provider.qualificationStatus} (not yet QUALIFIED).`,
        });
      }

      if (
        node.provider.accreditedUntilIso &&
        node.provider.accreditedUntilIso < node.calibrationDateIso
      ) {
        issues.push({
          code: 'EXPIRED_PROVIDER_ACCREDITATION',
          severity: 'ERROR',
          message: `Provider "${node.provider.name}" accreditation expired on ${node.provider.accreditedUntilIso} prior to calibration date ${node.calibrationDateIso}.`,
        });
      }

      const activeScopes = node.provider.scopes.filter((s) => s.isActive);
      if (node.requiredQuantity && activeScopes.length > 0) {
        const qtyLower = node.requiredQuantity.trim().toLowerCase();
        const matchingScope = activeScopes.find((s) => {
          const matchesQty =
            s.quantityMeasured.toLowerCase().includes(qtyLower) ||
            qtyLower.includes(s.quantityMeasured.toLowerCase()) ||
            s.instrumentCategory.toLowerCase().includes(qtyLower);
          if (!matchesQty) return false;
          if (
            node.requiredRangeMin !== undefined &&
            node.requiredRangeMin !== null &&
            s.minRange !== null &&
            node.requiredRangeMin < s.minRange
          ) {
            return false;
          }
          if (
            node.requiredRangeMax !== undefined &&
            node.requiredRangeMax !== null &&
            s.maxRange !== null &&
            node.requiredRangeMax > s.maxRange
          ) {
            return false;
          }
          return true;
        });
        if (!matchingScope) {
          issues.push({
            code: 'OUTSIDE_ACCREDITED_SCOPE',
            severity: 'WARNING',
            message: `Required parameter/range falls outside active verified scopes for "${node.provider.name}".`,
          });
        }
      }
    }

    if (!node.referenceStandard && !node.siEvidenceRef) {
      issues.push({
        code: 'MISSING_REFERENCE_STANDARD',
        severity: 'ERROR',
        message: 'Neither a reference standard nor SI traceability reference is recorded.',
      });
    } else if (node.referenceStandard) {
      if (node.referenceStandard.status !== 'ACTIVE') {
        issues.push({
          code: 'EXPIRED_REFERENCE_STANDARD',
          severity: 'ERROR',
          message: `Reference standard "${node.referenceStandard.standardCode}" has unresolved status ${node.referenceStandard.status}.`,
        });
      }
      if (
        node.referenceStandard.expiresOnIso &&
        node.referenceStandard.expiresOnIso < node.calibrationDateIso
      ) {
        issues.push({
          code: 'EXPIRED_REFERENCE_STANDARD',
          severity: 'ERROR',
          message: `Reference standard "${node.referenceStandard.standardCode}" calibration expired (${node.referenceStandard.expiresOnIso}) before ${node.calibrationDateIso}.`,
        });
      }
      if (!node.referenceStandard.nmiTraceabilityRef && !node.siEvidenceRef) {
        issues.push({
          code: 'MISSING_SI_EVIDENCE',
          severity: 'WARNING',
          message: 'SI / NMI reference evidence path is incomplete.',
        });
      }
    }

    currentId = node.parentLinkId;
  }

  const hasError = issues.some((i) => i.severity === 'ERROR');
  const hasMissing = issues.some(
    (i) => i.code === 'MISSING_CERTIFICATE' || i.code === 'MISSING_REFERENCE_STANDARD',
  );
  if (hasError) {
    return {
      status:
        hasMissing &&
        !issues.some(
          (i) => i.code !== 'MISSING_CERTIFICATE' && i.code !== 'MISSING_REFERENCE_STANDARD',
        )
          ? 'MISSING'
          : 'INVALID',
      issues,
    };
  }
  if (issues.length > 0) {
    return { status: 'WARNING', issues };
  }
  return { status: 'VERIFIED', issues: [] };
}

const ORDERED_STAGES: readonly CalibrationStage[] = [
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
];

export function nextCalibrationStage(
  current: CalibrationStage,
  mode: CalibrationWorkflowMode,
): CalibrationStage | null {
  const idx = ORDERED_STAGES.indexOf(current);
  if (idx < 0 || idx >= ORDERED_STAGES.length - 1) return null;
  // Internal calibrations with self-documented worksheets may bypass external certificate receipt
  // or step through sequentially cleanly. Keep full 12-stage sequence traceable with mode context.
  void mode;
  return ORDERED_STAGES[idx + 1] ?? null;
}

export function isValidStageTransition(
  from: CalibrationStage,
  to: CalibrationStage,
  mode: CalibrationWorkflowMode,
): boolean {
  const fromIdx = ORDERED_STAGES.indexOf(from);
  const toIdx = ORDERED_STAGES.indexOf(to);
  if (fromIdx < 0 || toIdx <= fromIdx) return false;
  if (toIdx === fromIdx + 1) return true;
  // Internal lab workflows may skip CERTIFICATE_RECEIVED directly to TECHNICAL_REVIEWED
  if (
    mode === 'INTERNAL_CALIBRATION' &&
    from === 'CALIBRATION_PERFORMED' &&
    to === 'TECHNICAL_REVIEWED'
  ) {
    return true;
  }
  return false;
}

export interface IlacG24Recommendation {
  readonly action: 'SHORTEN' | 'MAINTAIN' | 'EXTEND_CANDIDATE';
  readonly recommendedDays: number;
  readonly technicalRationale: string;
}

/**
 * ILAC G24:2022 advisory interval evaluation (never mutates equipment automatically).
 * Uses empirical calibration pass/fail history rather than a fixed universal interval.
 */
export function evaluateIlacG24Interval(input: {
  readonly currentIntervalDays: number;
  readonly recentResults: readonly ('PASS' | 'FAIL' | 'CONDITIONAL_RESTRICTED_USE')[];
}): IlacG24Recommendation {
  const current = Math.max(30, input.currentIntervalDays);
  const recent = input.recentResults.slice(0, 5);
  const failCount = recent.filter((r) => r === 'FAIL').length;
  const conditionalCount = recent.filter((r) => r === 'CONDITIONAL_RESTRICTED_USE').length;

  if (failCount >= 1 || conditionalCount >= 2) {
    return {
      action: 'SHORTEN',
      recommendedDays: Math.max(30, Math.round(current * 0.5)),
      technicalRationale:
        'Recent out-of-tolerance or repeated conditional results observed; shortening the interval reduces measurement risk per ILAC G24.',
    };
  }
  if (recent.length >= 3 && recent.every((r) => r === 'PASS')) {
    return {
      action: 'EXTEND_CANDIDATE',
      recommendedDays: Math.min(1825, Math.round(current * 1.25)),
      technicalRationale:
        'Three or more consecutive in-tolerance calibrations observed; interval extension may be evaluated subject to risk & drift review.',
    };
  }
  return {
    action: 'MAINTAIN',
    recommendedDays: current,
    technicalRationale:
      'Maintain existing manufacturer/method calibration interval until at least 3 consecutive history points accumulate.',
  };
}
