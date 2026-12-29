import { describe, expect, it } from 'vitest';
import { evaluateDecisionRule } from './decision-rule';

describe('evaluateDecisionRule', () => {
  it('simple acceptance passes inside limits', () => {
    const r = evaluateDecisionRule({
      rule: 'SIMPLE_ACCEPTANCE',
      measuredValue: 10,
      lowerLimit: 9,
      upperLimit: 11,
      expandedUncertainty: 0.2,
    });
    expect(r.outcome).toBe('PASS');
  });

  it('simple acceptance fails outside limits', () => {
    const r = evaluateDecisionRule({
      rule: 'SIMPLE_ACCEPTANCE',
      measuredValue: 11.1,
      lowerLimit: 9,
      upperLimit: 11,
      expandedUncertainty: 0.2,
    });
    expect(r.outcome).toBe('FAIL');
  });

  it('guard band 2U makes near-limit value indeterminate', () => {
    const r = evaluateDecisionRule({
      rule: 'GUARD_BAND_U_MINUS_2U',
      measuredValue: 10.8,
      lowerLimit: 9,
      upperLimit: 11,
      expandedUncertainty: 0.2,
    });
    expect(r.outcome).toBe('INDETERMINATE');
    expect(r.acceptanceUpperLimit).toBeCloseTo(10.6, 6);
  });

  it('guard band 2U fails clearly outside spec', () => {
    const r = evaluateDecisionRule({
      rule: 'GUARD_BAND_U_MINUS_2U',
      measuredValue: 11.2,
      lowerLimit: 9,
      upperLimit: 11,
      expandedUncertainty: 0.2,
    });
    expect(r.outcome).toBe('FAIL');
  });

  it('empty acceptance zone returns indeterminate', () => {
    const r = evaluateDecisionRule({
      rule: 'GUARD_BAND_U_MINUS_2U',
      measuredValue: 10,
      lowerLimit: 9.9,
      upperLimit: 10.1,
      expandedUncertainty: 0.2,
    });
    expect(r.outcome).toBe('INDETERMINATE');
  });

  it('validates inputs', () => {
    expect(() =>
      evaluateDecisionRule({ rule: 'SIMPLE_ACCEPTANCE', measuredValue: 1, expandedUncertainty: 0 }),
    ).toThrow();
    expect(() =>
      evaluateDecisionRule({
        rule: 'SIMPLE_ACCEPTANCE',
        measuredValue: 1,
        lowerLimit: 2,
        upperLimit: 1,
        expandedUncertainty: 0,
      }),
    ).toThrow();
  });
});
