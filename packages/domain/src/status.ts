import { isIsoDate } from './dates';

/**
 * Pure equipment status derivation engine (DATABASE_DESIGN.md §7, C-01, C-08).
 *
 * Precedence (highest first):
 * 1. Open FAIL-triggered investigation, OR latest calibration result FAIL without release,
 *    OR latest closed decision KEEP_OUT_OF_SERVICE / RECALIBRATE_REQUIRED / DISPOSE without a
 *    newer PASS calibration -> OUT_OF_SERVICE.
 * 2. Open CORRECTIVE maintenance -> UNDER_MAINTENANCE.
 * 3. calibrationRequired AND nextDueDate < todayLocal -> OVERDUE.
 * 4. calibrationRequired AND daysUntil(todayLocal, nextDueDate) <= calibrationDueWindowDays -> CALIBRATION_DUE.
 * 5. Active conditional restriction (CONDITIONAL_RESTRICTED_USE unreleased OR RELEASE_RESTRICTED
 *    without a newer PASS / RELEASE_UNRESTRICTED) -> AVAILABLE with restricted: true (UI NEVER
 *    displays plain "Available").
 * 6. Otherwise -> AVAILABLE (restricted: false).
 *
 * Note: Equipment with calibrationRequired = false skips rules 3 and 4.
 * Preventive maintenance never changes status in V1 (A-08).
 */

export const EQUIPMENT_STATUSES = [
  'AVAILABLE',
  'CALIBRATION_DUE',
  'OVERDUE',
  'UNDER_MAINTENANCE',
  'OUT_OF_SERVICE',
] as const;

export type EquipmentStatus = (typeof EQUIPMENT_STATUSES)[number];

export const CALIBRATION_RESULTS = ['PASS', 'FAIL', 'CONDITIONAL_RESTRICTED_USE'] as const;
export type CalibrationResult = (typeof CALIBRATION_RESULTS)[number];

export const INVESTIGATION_DECISIONS = [
  'RELEASE_UNRESTRICTED',
  'RELEASE_RESTRICTED',
  'KEEP_OUT_OF_SERVICE',
  'RECALIBRATE_REQUIRED',
  'DISPOSE',
] as const;
export type InvestigationDecision = (typeof INVESTIGATION_DECISIONS)[number];

export interface StatusDerivationInput {
  readonly calibrationRequired: boolean;
  readonly nextDueDate: string | null;
  readonly todayLocal: string;
  readonly calibrationDueWindowDays: number;
  readonly hasOpenFailInvestigation: boolean;
  readonly hasOpenCorrectiveMaintenance: boolean;
  readonly latestCalibrationResult: CalibrationResult | null;
  readonly latestCalibrationRestrictionText: string | null;
  /** True when the latest calibration record itself already has a closed investigation decision. */
  readonly latestCalibrationHasDecision: boolean;
  readonly latestDecision: InvestigationDecision | null;
  readonly latestDecisionRestrictionText: string | null;
}

export interface DerivedEquipmentStatus {
  readonly status: EquipmentStatus;
  readonly restricted: boolean;
  readonly restrictionText: string | null;
}

function isoDateToUtcDay(value: string): number {
  if (!isIsoDate(value)) {
    throw new RangeError(`Not a valid calendar date: ${value}`);
  }
  const [y, m, d] = value.split('-').map(Number) as [number, number, number];
  return Math.floor(Date.UTC(y, m - 1, d) / 86_400_000);
}

/** Whole calendar days from `fromIsoDate` to `toIsoDate` (negative when `toIsoDate` is in the past). */
export function daysBetweenIsoDates(fromIsoDate: string, toIsoDate: string): number {
  return isoDateToUtcDay(toIsoDate) - isoDateToUtcDay(fromIsoDate);
}

/** Adds whole calendar days to a `YYYY-MM-DD` date and returns `YYYY-MM-DD`. */
export function computeNextDueDate(performedOnIsoDate: string, intervalDays: number): string {
  if (!isIsoDate(performedOnIsoDate)) {
    throw new RangeError(`Not a valid calendar date: ${performedOnIsoDate}`);
  }
  if (!Number.isInteger(intervalDays) || intervalDays <= 0) {
    throw new RangeError(`Interval days must be a positive integer: ${intervalDays}`);
  }
  const [y, m, d] = performedOnIsoDate.split('-').map(Number) as [number, number, number];
  const next = new Date(Date.UTC(y, m - 1, d + intervalDays));
  const year = next.getUTCFullYear();
  const month = String(next.getUTCMonth() + 1).padStart(2, '0');
  const day = String(next.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

const HOLD_OUT_DECISIONS: ReadonlySet<InvestigationDecision> = new Set([
  'KEEP_OUT_OF_SERVICE',
  'RECALIBRATE_REQUIRED',
  'DISPOSE',
]);

export function deriveEquipmentStatus(input: StatusDerivationInput): DerivedEquipmentStatus {
  // Rule 1: OUT_OF_SERVICE precedence.
  const latestFailUnreleased =
    input.latestCalibrationResult === 'FAIL' && !input.latestCalibrationHasDecision;
  const heldOutByDecision =
    input.latestCalibrationResult !== 'PASS' &&
    input.latestDecision !== null &&
    HOLD_OUT_DECISIONS.has(input.latestDecision);

  if (input.hasOpenFailInvestigation || latestFailUnreleased || heldOutByDecision) {
    return { status: 'OUT_OF_SERVICE', restricted: false, restrictionText: null };
  }

  // Rule 2: Open CORRECTIVE maintenance -> UNDER_MAINTENANCE.
  if (input.hasOpenCorrectiveMaintenance) {
    return { status: 'UNDER_MAINTENANCE', restricted: false, restrictionText: null };
  }

  // Determine whether a conditional restriction flag is currently active (C-01).
  let restricted = false;
  let restrictionText: string | null = null;
  if (input.latestCalibrationResult === 'CONDITIONAL_RESTRICTED_USE') {
    if (!input.latestCalibrationHasDecision) {
      restricted = true;
      restrictionText = input.latestCalibrationRestrictionText;
    } else if (input.latestDecision === 'RELEASE_RESTRICTED') {
      restricted = true;
      restrictionText =
        input.latestDecisionRestrictionText ?? input.latestCalibrationRestrictionText;
    }
  } else if (
    input.latestCalibrationResult !== 'PASS' &&
    input.latestDecision === 'RELEASE_RESTRICTED'
  ) {
    restricted = true;
    restrictionText = input.latestDecisionRestrictionText;
  }

  // Rules 3 and 4: Due date logic (skipped when calibrationRequired is false).
  if (input.calibrationRequired && input.nextDueDate !== null) {
    const daysLeft = daysBetweenIsoDates(input.todayLocal, input.nextDueDate);
    if (daysLeft < 0) {
      return { status: 'OVERDUE', restricted, restrictionText };
    }
    if (daysLeft <= input.calibrationDueWindowDays) {
      return { status: 'CALIBRATION_DUE', restricted, restrictionText };
    }
  }

  // Rules 5 and 6: AVAILABLE (with restriction flag if active).
  return { status: 'AVAILABLE', restricted, restrictionText };
}
