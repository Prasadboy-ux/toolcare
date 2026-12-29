export const DECISION_RULES = [
  'SIMPLE_ACCEPTANCE',
  'GUARD_BAND_U_MINUS_2U',
  'GUARD_BAND_U_MINUS_1U',
  'CONSUMER_RISK_GB',
] as const;

export type DecisionRuleCode = (typeof DECISION_RULES)[number];

export type ConformityOutcome = 'PASS' | 'FAIL' | 'INDETERMINATE';

export interface DecisionRuleInput {
  readonly rule: DecisionRuleCode;
  readonly measuredValue: number;
  readonly lowerLimit?: number | null;
  readonly upperLimit?: number | null;
  readonly expandedUncertainty: number;
}

export interface DecisionRuleResult {
  readonly rule: DecisionRuleCode;
  readonly outcome: ConformityOutcome;
  readonly measuredValue: number;
  readonly lowerLimit: number | null;
  readonly upperLimit: number | null;
  readonly expandedUncertainty: number;
  readonly acceptanceLowerLimit: number | null;
  readonly acceptanceUpperLimit: number | null;
  readonly rationale: string;
}

function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

export function evaluateDecisionRule(input: DecisionRuleInput): DecisionRuleResult {
  if (!isFiniteNumber(input.measuredValue)) {
    throw new Error('measuredValue must be a finite number.');
  }
  if (!isFiniteNumber(input.expandedUncertainty) || input.expandedUncertainty < 0) {
    throw new Error('expandedUncertainty must be a finite number >= 0.');
  }
  const hasLower = input.lowerLimit !== undefined && input.lowerLimit !== null;
  const hasUpper = input.upperLimit !== undefined && input.upperLimit !== null;
  if (!hasLower && !hasUpper) {
    throw new Error('At least one specification limit is required.');
  }
  if (hasLower && !isFiniteNumber(input.lowerLimit)) throw new Error('lowerLimit must be finite.');
  if (hasUpper && !isFiniteNumber(input.upperLimit)) throw new Error('upperLimit must be finite.');
  const lower = hasLower ? (input.lowerLimit as number) : null;
  const upper = hasUpper ? (input.upperLimit as number) : null;
  if (lower !== null && upper !== null && lower > upper) {
    throw new Error('lowerLimit must be <= upperLimit.');
  }

  const u = input.expandedUncertainty;
  let acceptanceLower = lower;
  let acceptanceUpper = upper;
  let rationale = '';

  switch (input.rule) {
    case 'SIMPLE_ACCEPTANCE':
      acceptanceLower = lower;
      acceptanceUpper = upper;
      rationale =
        'Simple acceptance: pass when measured value is within specification limits (measurement uncertainty not used as a guard band).';
      break;
    case 'GUARD_BAND_U_MINUS_2U':
      acceptanceLower = lower === null ? null : lower + 2 * u;
      acceptanceUpper = upper === null ? null : upper - 2 * u;
      rationale =
        'Guard band (ILAC G8 style): acceptance zone reduced by 2U to limit probability of false acceptance.';
      break;
    case 'GUARD_BAND_U_MINUS_1U':
      acceptanceLower = lower === null ? null : lower + u;
      acceptanceUpper = upper === null ? null : upper - u;
      rationale = 'Guard band: acceptance zone reduced by 1U.';
      break;
    case 'CONSUMER_RISK_GB':
      acceptanceLower = lower === null ? null : lower + u;
      acceptanceUpper = upper === null ? null : upper - u;
      rationale =
        'Consumer-risk guard band: acceptance zone reduced by U; values in guard band are indeterminate/fail depending on policy.';
      break;
    default: {
      const _exhaustive: never = input.rule;
      throw new Error(`Unsupported decision rule: ${String(_exhaustive)}`);
    }
  }

  if (acceptanceLower !== null && acceptanceUpper !== null && acceptanceLower > acceptanceUpper) {
    return {
      rule: input.rule,
      outcome: 'INDETERMINATE',
      measuredValue: input.measuredValue,
      lowerLimit: lower,
      upperLimit: upper,
      expandedUncertainty: u,
      acceptanceLowerLimit: acceptanceLower,
      acceptanceUpperLimit: acceptanceUpper,
      rationale: `${rationale} Acceptance zone is empty because guard band exceeds specification; result is indeterminate.`,
    };
  }

  const belowLower = acceptanceLower !== null && input.measuredValue < acceptanceLower;
  const aboveUpper = acceptanceUpper !== null && input.measuredValue > acceptanceUpper;
  const insideSpec =
    (lower === null || input.measuredValue >= lower) &&
    (upper === null || input.measuredValue <= upper);
  const insideAcceptance = !belowLower && !aboveUpper;

  let outcome: ConformityOutcome;
  if (insideAcceptance) {
    outcome = 'PASS';
  } else if (input.rule === 'SIMPLE_ACCEPTANCE') {
    outcome = 'FAIL';
  } else {
    // In guard-band rules, values outside acceptance but inside spec are risky/indeterminate.
    outcome = insideSpec ? 'INDETERMINATE' : 'FAIL';
  }

  return {
    rule: input.rule,
    outcome,
    measuredValue: input.measuredValue,
    lowerLimit: lower,
    upperLimit: upper,
    expandedUncertainty: u,
    acceptanceLowerLimit: acceptanceLower,
    acceptanceUpperLimit: acceptanceUpper,
    rationale,
  };
}
