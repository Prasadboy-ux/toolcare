import { describe, expect, it } from 'vitest';
import {
  computeNextDueDate,
  daysBetweenIsoDates,
  deriveEquipmentStatus,
  type StatusDerivationInput,
} from './status';

function baseInput(overrides: Partial<StatusDerivationInput> = {}): StatusDerivationInput {
  return {
    calibrationRequired: true,
    nextDueDate: '2027-06-01',
    todayLocal: '2026-12-26',
    calibrationDueWindowDays: 14,
    hasOpenFailInvestigation: false,
    hasOpenCorrectiveMaintenance: false,
    latestCalibrationResult: 'PASS',
    latestCalibrationRestrictionText: null,
    latestCalibrationHasDecision: false,
    latestDecision: null,
    latestDecisionRestrictionText: null,
    ...overrides,
  };
}

describe('deriveEquipmentStatus', () => {
  it('returns AVAILABLE when healthy and not due soon', () => {
    expect(deriveEquipmentStatus(baseInput())).toEqual({
      status: 'AVAILABLE',
      restricted: false,
      restrictionText: null,
    });
  });

  it('Rule 1: OUT_OF_SERVICE beats maintenance, overdue, and restriction', () => {
    expect(
      deriveEquipmentStatus(
        baseInput({
          hasOpenFailInvestigation: true,
          hasOpenCorrectiveMaintenance: true,
          nextDueDate: '2020-01-01',
        }),
      ),
    ).toEqual({ status: 'OUT_OF_SERVICE', restricted: false, restrictionText: null });

    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'FAIL',
          latestCalibrationHasDecision: false,
        }),
      ),
    ).toEqual({ status: 'OUT_OF_SERVICE', restricted: false, restrictionText: null });

    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'FAIL',
          latestCalibrationHasDecision: true,
          latestDecision: 'KEEP_OUT_OF_SERVICE',
        }),
      ),
    ).toEqual({ status: 'OUT_OF_SERVICE', restricted: false, restrictionText: null });

    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'FAIL',
          latestCalibrationHasDecision: true,
          latestDecision: 'RECALIBRATE_REQUIRED',
        }),
      ),
    ).toEqual({ status: 'OUT_OF_SERVICE', restricted: false, restrictionText: null });

    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'FAIL',
          latestCalibrationHasDecision: true,
          latestDecision: 'DISPOSE',
        }),
      ),
    ).toEqual({ status: 'OUT_OF_SERVICE', restricted: false, restrictionText: null });
  });

  it('allows a newer PASS calibration to release a prior hold-out decision', () => {
    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'PASS',
          latestDecision: 'RECALIBRATE_REQUIRED',
        }),
      ),
    ).toEqual({ status: 'AVAILABLE', restricted: false, restrictionText: null });
  });

  it('Rule 2: UNDER_MAINTENANCE beats overdue and due soon', () => {
    expect(
      deriveEquipmentStatus(
        baseInput({
          hasOpenCorrectiveMaintenance: true,
          nextDueDate: '2020-01-01',
        }),
      ),
    ).toEqual({ status: 'UNDER_MAINTENANCE', restricted: false, restrictionText: null });
  });

  it('Rule 3 & 4: OVERDUE and CALIBRATION_DUE respect configurable window', () => {
    expect(deriveEquipmentStatus(baseInput({ nextDueDate: '2026-12-25' }))).toEqual({
      status: 'OVERDUE',
      restricted: false,
      restrictionText: null,
    });
    expect(deriveEquipmentStatus(baseInput({ nextDueDate: '2026-12-26' }))).toEqual({
      status: 'CALIBRATION_DUE',
      restricted: false,
      restrictionText: null,
    });
    expect(
      deriveEquipmentStatus(baseInput({ nextDueDate: '2027-01-09', calibrationDueWindowDays: 14 })),
    ).toEqual({ status: 'CALIBRATION_DUE', restricted: false, restrictionText: null });
    expect(
      deriveEquipmentStatus(baseInput({ nextDueDate: '2027-01-10', calibrationDueWindowDays: 14 })),
    ).toEqual({ status: 'AVAILABLE', restricted: false, restrictionText: null });
    expect(
      deriveEquipmentStatus(baseInput({ nextDueDate: '2027-01-10', calibrationDueWindowDays: 30 })),
    ).toEqual({ status: 'CALIBRATION_DUE', restricted: false, restrictionText: null });
  });

  it('skips OVERDUE and CALIBRATION_DUE when calibrationRequired is false or nextDueDate is null', () => {
    expect(
      deriveEquipmentStatus(baseInput({ calibrationRequired: false, nextDueDate: '2020-01-01' })),
    ).toEqual({ status: 'AVAILABLE', restricted: false, restrictionText: null });
    expect(
      deriveEquipmentStatus(baseInput({ calibrationRequired: true, nextDueDate: null })),
    ).toEqual({ status: 'AVAILABLE', restricted: false, restrictionText: null });
  });

  it('Rule 5 (C-01): CONDITIONAL_RESTRICTED_USE never sets OUT_OF_SERVICE and keeps restriction flag', () => {
    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'CONDITIONAL_RESTRICTED_USE',
          latestCalibrationRestrictionText: 'Max 50 mm only',
          latestCalibrationHasDecision: false,
        }),
      ),
    ).toEqual({ status: 'AVAILABLE', restricted: true, restrictionText: 'Max 50 mm only' });

    // Released with restriction uses decision text (or falls back to calibration text).
    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'CONDITIONAL_RESTRICTED_USE',
          latestCalibrationRestrictionText: 'Original text',
          latestCalibrationHasDecision: true,
          latestDecision: 'RELEASE_RESTRICTED',
          latestDecisionRestrictionText: 'Decision restriction',
        }),
      ),
    ).toEqual({ status: 'AVAILABLE', restricted: true, restrictionText: 'Decision restriction' });
    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'CONDITIONAL_RESTRICTED_USE',
          latestCalibrationRestrictionText: 'Fallback text',
          latestCalibrationHasDecision: true,
          latestDecision: 'RELEASE_RESTRICTED',
          latestDecisionRestrictionText: null,
        }),
      ),
    ).toEqual({ status: 'AVAILABLE', restricted: true, restrictionText: 'Fallback text' });

    // Released unrestricted clears restriction flag.
    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'CONDITIONAL_RESTRICTED_USE',
          latestCalibrationRestrictionText: 'Cleared',
          latestCalibrationHasDecision: true,
          latestDecision: 'RELEASE_UNRESTRICTED',
        }),
      ),
    ).toEqual({ status: 'AVAILABLE', restricted: false, restrictionText: null });

    // FAIL released with RELEASE_RESTRICTED keeps restriction flag.
    expect(
      deriveEquipmentStatus(
        baseInput({
          latestCalibrationResult: 'FAIL',
          latestCalibrationHasDecision: true,
          latestDecision: 'RELEASE_RESTRICTED',
          latestDecisionRestrictionText: 'Temp range 20-22C',
        }),
      ),
    ).toEqual({ status: 'AVAILABLE', restricted: true, restrictionText: 'Temp range 20-22C' });

    // Restriction flag is preserved even when OVERDUE or CALIBRATION_DUE.
    expect(
      deriveEquipmentStatus(
        baseInput({
          nextDueDate: '2026-12-20',
          latestCalibrationResult: 'CONDITIONAL_RESTRICTED_USE',
          latestCalibrationRestrictionText: 'Restricted',
        }),
      ),
    ).toEqual({ status: 'OVERDUE', restricted: true, restrictionText: 'Restricted' });
  });
});

describe('date math helpers', () => {
  it('computes day differences and next due dates accurately', () => {
    expect(daysBetweenIsoDates('2026-12-26', '2026-12-31')).toBe(5);
    expect(daysBetweenIsoDates('2026-12-26', '2026-12-20')).toBe(-6);
    expect(computeNextDueDate('2026-12-26', 14)).toBe('2027-01-09');
    expect(computeNextDueDate('2024-02-28', 1)).toBe('2024-02-29');
    expect(() => daysBetweenIsoDates('bad', '2026-12-26')).toThrow(RangeError);
    expect(() => computeNextDueDate('bad', 30)).toThrow(RangeError);
    expect(() => computeNextDueDate('2026-12-26', 0)).toThrow(RangeError);
    expect(() => computeNextDueDate('2026-12-26', 1.5)).toThrow(RangeError);
  });
});
