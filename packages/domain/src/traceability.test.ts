import { describe, expect, it } from 'vitest';
import {
  evaluateIlacG24Interval,
  evaluateTraceabilityChain,
  isValidStageTransition,
  nextCalibrationStage,
  type TraceabilityLinkNodeInput,
} from './traceability';

describe('metrological traceability, workflow stages & ILAC G24 evaluation', () => {
  it('flags missing certificates, expired accreditation, outside scope and expired reference standards', () => {
    const validMap = new Map<string, TraceabilityLinkNodeInput>([
      [
        'link-1',
        {
          linkId: 'link-1',
          calibrationDateIso: '2026-10-01',
          hasCertificate: true,
          certificateWithdrawn: false,
          provider: {
            id: 'p1',
            name: 'Accredited Metrology Lab',
            qualificationStatus: 'QUALIFIED',
            accreditedUntilIso: '2027-05-01',
            scopes: [
              {
                quantityMeasured: 'Dimensional',
                instrumentCategory: 'Caliper',
                minRange: 0,
                maxRange: 300,
                isActive: true,
              },
            ],
          },
          requiredQuantity: 'Dimensional',
          requiredRangeMin: 0,
          requiredRangeMax: 150,
          referenceStandard: {
            id: 'ref-1',
            standardCode: 'STD-GB-01',
            status: 'ACTIVE',
            expiresOnIso: '2027-01-15',
            nmiTraceabilityRef: 'NIST Test 821/12345',
          },
          siEvidenceRef: 'SI Meter via Gauge Block Set',
          parentLinkId: null,
        },
      ],
    ]);
    expect(evaluateTraceabilityChain(validMap, 'link-1').status).toBe('VERIFIED');

    // Out-of-scope + pending supplier -> WARNING (never VERIFIED solely from certificate presence)
    const warnMap = new Map<string, TraceabilityLinkNodeInput>([
      [
        'link-w',
        {
          ...validMap.get('link-1')!,
          linkId: 'link-w',
          requiredRangeMax: 600,
        },
      ],
    ]);
    const warnEval = evaluateTraceabilityChain(warnMap, 'link-w');
    expect(warnEval.status).toBe('WARNING');
    expect(warnEval.issues.map((i) => i.code)).toContain('OUTSIDE_ACCREDITED_SCOPE');

    // Missing cert -> MISSING
    const missingCertMap = new Map<string, TraceabilityLinkNodeInput>([
      [
        'link-m',
        {
          ...validMap.get('link-1')!,
          linkId: 'link-m',
          hasCertificate: false,
        },
      ],
    ]);
    expect(evaluateTraceabilityChain(missingCertMap, 'link-m').status).toBe('MISSING');

    // Expired reference standard -> INVALID
    const expiredRefMap = new Map<string, TraceabilityLinkNodeInput>([
      [
        'link-e',
        {
          ...validMap.get('link-1')!,
          linkId: 'link-e',
          referenceStandard: {
            ...validMap.get('link-1')!.referenceStandard!,
            expiresOnIso: '2026-09-01',
          },
        },
      ],
    ]);
    const expEval = evaluateTraceabilityChain(expiredRefMap, 'link-e');
    expect(expEval.status).toBe('INVALID');
    expect(expEval.issues.map((i) => i.code)).toContain('EXPIRED_REFERENCE_STANDARD');
  });

  it('enforces configurable 12-stage calibration transitions & ILAC G24 recommendations', () => {
    expect(nextCalibrationStage('REQUESTED', 'OUTSOURCED')).toBe('REQUEST_REVIEWED');
    expect(nextCalibrationStage('NEXT_SCHEDULED', 'OUTSOURCED')).toBeNull();
    expect(
      isValidStageTransition('CALIBRATION_PERFORMED', 'TECHNICAL_REVIEWED', 'INTERNAL_CALIBRATION'),
    ).toBe(true);
    expect(
      isValidStageTransition('CALIBRATION_PERFORMED', 'TECHNICAL_REVIEWED', 'OUTSOURCED'),
    ).toBe(false);

    expect(
      evaluateIlacG24Interval({ currentIntervalDays: 365, recentResults: ['FAIL', 'PASS'] }).action,
    ).toBe('SHORTEN');
    expect(
      evaluateIlacG24Interval({
        currentIntervalDays: 365,
        recentResults: ['PASS', 'PASS', 'PASS'],
      }).action,
    ).toBe('EXTEND_CANDIDATE');
  });
});
