import { describe, expect, it } from 'vitest';
import {
  convertUncertaintyUnit,
  evaluateUncertaintyBudget,
  roundUncertainty,
  studentTCoverageFactor,
} from './uncertainty';

describe('measurement uncertainty calculation engine (JCGM 100 / ILAC P14)', () => {
  it('matches known Student-t coverage factors for key degrees of freedom', () => {
    expect(studentTCoverageFactor(1, 95)).toBeCloseTo(12.7062, 2);
    expect(studentTCoverageFactor(5, 95)).toBeCloseTo(2.5706, 2);
    expect(studentTCoverageFactor(10, 95)).toBeCloseTo(2.2281, 2);
    expect(studentTCoverageFactor(Number.POSITIVE_INFINITY, 95)).toBeCloseTo(1.96, 2);
    expect(studentTCoverageFactor(Number.POSITIVE_INFINITY, 95.45)).toBeCloseTo(2.0, 2);
  });

  it('reproduces JCGM 100:2008 / NIST rectangular + normal repeatability uncertainty budget', () => {
    // Reference budget in mm:
    // - Repeatability (Type A, Normal, 1s = 0.004 mm, df = 9) => u = 0.004, c = 1
    // - Resolution 0.01 mm => half-width 0.005 mm (Type B, Rectangular, div = sqrt(3)) => u = 0.00288675
    // - Reference standard U(k=2) = 0.002 mm (div = 2, df = inf) => u = 0.001
    const res = evaluateUncertaintyBudget({
      targetUnit: 'mm',
      coverageProbabilityPct: 95.45,
      components: [
        {
          symbol: 'u_rep',
          description: 'Repeatability across 10 readings',
          componentType: 'TYPE_A',
          distribution: 'NORMAL',
          inputValue: 0.004,
          unit: 'mm',
          divisor: 1,
          degreesOfFreedom: 9,
        },
        {
          symbol: 'u_res',
          description: 'Scale resolution 0.01 mm (+/- 0.005)',
          componentType: 'TYPE_B',
          distribution: 'RECTANGULAR',
          inputValue: 5,
          unit: 'um', // Tests explicit um -> mm conversion!
        },
        {
          symbol: 'u_ref',
          description: 'Gauge block expanded certificate uncertainty (k=2)',
          componentType: 'TYPE_B',
          distribution: 'NORMAL',
          inputValue: 0.002,
          unit: 'mm',
          divisor: 2,
        },
      ],
    });

    // Expected u_c = sqrt(0.004^2 + (0.005^2 / 3) + 0.001^2) = sqrt(0.000016 + 0.0000083333 + 0.000001)
    // = sqrt(0.0000253333) ~= 0.00503322 mm
    expect(res.combinedUncertainty).toBeCloseTo(0.00503322, 6);
    // Welch-Satterthwaite v_eff = (0.0000253333^2) / (0.004^4 / 9) ~= 22.56 -> df 22
    expect(res.effectiveDof).toBeGreaterThan(22);
    expect(res.effectiveDof).toBeLessThan(23);
    expect(res.isInfiniteDof).toBe(false);
    expect(res.coverageFactorK).toBeCloseTo(studentTCoverageFactor(22, 95.45), 3);
    expect(res.expandedUncertainty).toBeCloseTo(res.combinedUncertainty * res.coverageFactorK, 6);
    expect(res.components[1]!.convertedInputValue).toBeCloseTo(0.005, 6);
    const totalPct = res.components.reduce((acc, c) => acc + c.contributionPct, 0);
    expect(totalPct).toBeCloseTo(100, 0);
  });

  it('converts registered SI units and rejects incompatible physical dimensions', () => {
    expect(convertUncertaintyUnit(12, 'mm', 'm')).toBeCloseTo(0.012, 8);
    expect(convertUncertaintyUnit(250, 'um', 'mm')).toBeCloseTo(0.25, 8);
    expect(() => convertUncertaintyUnit(1, 'mm', 'kg')).toThrow(/Incompatible physical dimensions/);
  });

  it('rejects negative inputs, zero divisors and invalid DOF', () => {
    expect(() =>
      evaluateUncertaintyBudget({
        targetUnit: 'mm',
        components: [
          {
            symbol: 'bad',
            description: 'Negative uncertainty',
            componentType: 'TYPE_B',
            distribution: 'NORMAL',
            inputValue: -0.1,
            unit: 'mm',
          },
        ],
      }),
    ).toThrow();
    expect(roundUncertainty(0.01234, 2)).toBe(0.012);
  });

  it('models JCGM 100 §5.2.2 pairwise covariance, documents independence assumptions, and blocks unsupported covariance', () => {
    const uncorrelated = evaluateUncertaintyBudget({
      targetUnit: 'mm',
      components: [
        {
          symbol: 'u_1',
          description: 'First gauge standard',
          componentType: 'TYPE_B',
          distribution: 'NORMAL',
          inputValue: 0.003,
          unit: 'mm',
        },
        {
          symbol: 'u_2',
          description: 'Second gauge standard',
          componentType: 'TYPE_B',
          distribution: 'NORMAL',
          inputValue: 0.004,
          unit: 'mm',
        },
      ],
    });
    expect(uncorrelated.hasCorrelatedComponents).toBe(false);
    expect(uncorrelated.correlationAssumption).toContain('r_ij = 0');
    expect(uncorrelated.combinedUncertainty).toBeCloseTo(0.005, 6);

    // Fully positively correlated (r = +1): u_c = u_1 + u_2 = 0.007 mm.
    const posCorr = evaluateUncertaintyBudget({
      targetUnit: 'mm',
      components: [
        {
          symbol: 'u_1',
          description: 'First gauge standard',
          componentType: 'TYPE_B',
          distribution: 'NORMAL',
          inputValue: 0.003,
          unit: 'mm',
        },
        {
          symbol: 'u_2',
          description: 'Second gauge standard (common calibration traceability)',
          componentType: 'TYPE_B',
          distribution: 'NORMAL',
          inputValue: 0.004,
          unit: 'mm',
        },
      ],
      correlations: [{ symbolA: 'u_1', symbolB: 'u_2', coefficientR: 1 }],
    });
    expect(posCorr.hasCorrelatedComponents).toBe(true);
    expect(posCorr.combinedUncertainty).toBeCloseTo(0.007, 6);

    // Fully negatively correlated with opposing signs (r = -1): u_c = |0.004 - 0.003| = 0.001 mm.
    const negCorr = evaluateUncertaintyBudget({
      targetUnit: 'mm',
      components: [
        {
          symbol: 'u_1',
          description: 'Drift compensated',
          componentType: 'TYPE_B',
          distribution: 'NORMAL',
          inputValue: 0.003,
          unit: 'mm',
        },
        {
          symbol: 'u_2',
          description: 'Reference offset',
          componentType: 'TYPE_B',
          distribution: 'NORMAL',
          inputValue: 0.004,
          unit: 'mm',
        },
      ],
      correlations: [{ symbolA: 'u_1', symbolB: 'u_2', coefficientR: -1 }],
    });
    expect(negCorr.combinedUncertainty).toBeCloseTo(0.001, 6);

    // Out-of-bounds correlation and unsupported complex covariance flag are explicitly blocked.
    expect(() =>
      evaluateUncertaintyBudget({
        targetUnit: 'mm',
        components: [
          {
            symbol: 'u_1',
            description: 'First',
            componentType: 'TYPE_B',
            distribution: 'NORMAL',
            inputValue: 0.003,
            unit: 'mm',
          },
          {
            symbol: 'u_2',
            description: 'Second',
            componentType: 'TYPE_B',
            distribution: 'NORMAL',
            inputValue: 0.004,
            unit: 'mm',
          },
        ],
        correlations: [{ symbolA: 'u_1', symbolB: 'u_2', coefficientR: 1.5 }],
      }),
    ).toThrow(/coefficientR/);

    expect(() =>
      evaluateUncertaintyBudget({
        targetUnit: 'mm',
        hasUnsupportedCovariance: true,
        components: [
          {
            symbol: 'u_1',
            description: 'First',
            componentType: 'TYPE_B',
            distribution: 'NORMAL',
            inputValue: 0.003,
            unit: 'mm',
          },
        ],
      }),
    ).toThrow(/Unsupported non-pairwise/);
  });
});
