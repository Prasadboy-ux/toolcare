import type { ProbabilityDistribution, UncertaintyComponentType } from './types';

/**
 * Pure numerical measurement uncertainty engine aligned with JCGM 100:2008 (GUM),
 * ILAC P14:09/2020 and ILAC G17:01/2021 (ISO/IEC 17025 Clause 7.6).
 *
 * Designed around explicit, documented component models: never applies hidden generic
 * multipliers when user-defined sensitivity coefficients, divisors or degrees of freedom apply.
 */

export interface UnitFactor {
  readonly dimension: string;
  readonly toSiFactor: number;
}

const UNIT_REGISTRY: Readonly<Record<string, UnitFactor>> = {
  // Length (base: m)
  nm: { dimension: 'length', toSiFactor: 1e-9 },
  um: { dimension: 'length', toSiFactor: 1e-6 },
  µm: { dimension: 'length', toSiFactor: 1e-6 },
  mm: { dimension: 'length', toSiFactor: 1e-3 },
  cm: { dimension: 'length', toSiFactor: 1e-2 },
  m: { dimension: 'length', toSiFactor: 1 },
  // Mass (base: kg)
  ug: { dimension: 'mass', toSiFactor: 1e-9 },
  mg: { dimension: 'mass', toSiFactor: 1e-6 },
  g: { dimension: 'mass', toSiFactor: 1e-3 },
  kg: { dimension: 'mass', toSiFactor: 1 },
  // Temperature interval / delta (base: K; intervals in C and K are identical magnitude)
  mK: { dimension: 'temp_interval', toSiFactor: 1e-3 },
  K: { dimension: 'temp_interval', toSiFactor: 1 },
  C: { dimension: 'temp_interval', toSiFactor: 1 },
  '°C': { dimension: 'temp_interval', toSiFactor: 1 },
  // Pressure (base: Pa)
  Pa: { dimension: 'pressure', toSiFactor: 1 },
  kPa: { dimension: 'pressure', toSiFactor: 1e3 },
  MPa: { dimension: 'pressure', toSiFactor: 1e6 },
  bar: { dimension: 'pressure', toSiFactor: 1e5 },
  mbar: { dimension: 'pressure', toSiFactor: 100 },
  // Voltage (base: V)
  uV: { dimension: 'voltage', toSiFactor: 1e-6 },
  mV: { dimension: 'voltage', toSiFactor: 1e-3 },
  V: { dimension: 'voltage', toSiFactor: 1 },
  kV: { dimension: 'voltage', toSiFactor: 1e3 },
  // Electrical resistance (base: Ohm)
  mOhm: { dimension: 'resistance', toSiFactor: 1e-3 },
  Ohm: { dimension: 'resistance', toSiFactor: 1 },
  kOhm: { dimension: 'resistance', toSiFactor: 1e3 },
  MOhm: { dimension: 'resistance', toSiFactor: 1e6 },
  // Relative / dimensionless ratio (base: unitless 1)
  ppm: { dimension: 'ratio', toSiFactor: 1e-6 },
  '%': { dimension: 'ratio', toSiFactor: 1e-2 },
  unit: { dimension: 'ratio', toSiFactor: 1 },
};

export function convertUncertaintyUnit(
  value: number,
  fromUnit: string,
  targetUnit: string,
): number {
  const fromTrim = fromUnit.trim();
  const toTrim = targetUnit.trim();
  if (fromTrim === toTrim) return value;

  const fromSpec = UNIT_REGISTRY[fromTrim];
  const toSpec = UNIT_REGISTRY[toTrim];
  if (!fromSpec || !toSpec) {
    throw new Error(
      `Unsupported unit conversion from "${fromTrim}" to "${toTrim}". Use matching units or registered SI units.`,
    );
  }
  if (fromSpec.dimension !== toSpec.dimension) {
    throw new Error(
      `Incompatible physical dimensions: "${fromTrim}" (${fromSpec.dimension}) vs "${toTrim}" (${toSpec.dimension}).`,
    );
  }
  return (value * fromSpec.toSiFactor) / toSpec.toSiFactor;
}

export function defaultDivisorForDistribution(distribution: ProbabilityDistribution): number {
  switch (distribution) {
    case 'RECTANGULAR':
      return Math.sqrt(3);
    case 'TRIANGULAR':
      return Math.sqrt(6);
    case 'U_SHAPED':
      return Math.sqrt(2);
    case 'NORMAL':
    case 'STUDENT_T':
    case 'LOG_NORMAL':
      return 1;
  }
}

export interface UncertaintyComponentInput {
  readonly symbol: string;
  readonly description: string;
  readonly componentType: UncertaintyComponentType;
  readonly distribution: ProbabilityDistribution;
  readonly inputValue: number;
  readonly unit: string;
  readonly divisor?: number | null;
  readonly sensitivityCoeff?: number;
  readonly degreesOfFreedom?: number | null;
  readonly sourceReference?: string | null;
}

export interface UncertaintyCorrelationPairInput {
  readonly symbolA: string;
  readonly symbolB: string;
  readonly coefficientR: number;
  readonly justification?: string | null;
}

export interface EvaluatedUncertaintyCorrelationPair {
  readonly symbolA: string;
  readonly symbolB: string;
  readonly coefficientR: number;
  readonly covarianceContribution: number;
  readonly justification: string | null;
}

export interface EvaluatedUncertaintyComponent {
  readonly symbol: string;
  readonly description: string;
  readonly componentType: UncertaintyComponentType;
  readonly distribution: ProbabilityDistribution;
  readonly convertedInputValue: number;
  readonly unit: string;
  readonly divisor: number;
  readonly sensitivityCoeff: number;
  readonly degreesOfFreedom: number | null;
  readonly standardUncertainty: number;
  readonly contributionPct: number;
  readonly sourceReference: string | null;
}

export interface UncertaintyBudgetEvaluation {
  readonly targetUnit: string;
  readonly combinedUncertainty: number;
  readonly effectiveDof: number;
  readonly isInfiniteDof: boolean;
  readonly coverageProbabilityPct: number;
  readonly coverageFactorK: number;
  readonly expandedUncertainty: number;
  readonly roundedExpandedUncertainty: number;
  readonly hasCorrelatedComponents: boolean;
  readonly covarianceVarianceTerm: number;
  readonly correlationAssumption: string;
  readonly correlations: readonly EvaluatedUncertaintyCorrelationPair[];
  readonly components: readonly EvaluatedUncertaintyComponent[];
}

// Lanczos approximation for ln(Gamma(z)) accurate to ~15 digits for z > 0.
function logGamma(z: number): number {
  const coeffs = [
    76.18009172947146, -86.50532032941678, 24.01409824083091, -1.231739572450155,
    0.1208650973866179e-2, -0.5395239384953e-5,
  ];
  const x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (let j = 0; j < coeffs.length; j++) {
    y += 1;
    ser += coeffs[j]! / y;
  }
  return -tmp + Math.log((2.5066282746310007 * ser) / x);
}

// Regularized incomplete beta I_x(a, b) via Lentz continued fraction.
function betacf(a: number, b: number, x: number): number {
  const MAXIT = 200;
  const EPS = 3e-14;
  const FPMIN = 1e-30;
  const qab = a + b;
  const qap = a + 1;
  const qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < FPMIN) d = FPMIN;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= MAXIT; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < FPMIN) d = FPMIN;
    c = 1 + aa / c;
    if (Math.abs(c) < FPMIN) c = FPMIN;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < EPS) break;
  }
  return h;
}

function regularizedBeta(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(
    logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x),
  );
  if (x < (a + 1) / (a + b + 2)) {
    return (bt * betacf(a, b, x)) / a;
  }
  return 1 - (bt * betacf(b, a, 1 - x)) / b;
}

/** Two-tailed Student-t coverage factor k for given effective DOF and coverage probability (%). */
export function studentTCoverageFactor(
  effectiveDof: number,
  coverageProbabilityPct: number = 95.45,
): number {
  if (
    !Number.isFinite(coverageProbabilityPct) ||
    coverageProbabilityPct <= 50 ||
    coverageProbabilityPct >= 99.999
  ) {
    throw new Error('coverageProbabilityPct must be between 50 and 99.999.');
  }
  const pTwoTail = coverageProbabilityPct / 100;
  // Normal asymptotic inverse quantile for infinite DOF (~1.95996 at 95%, ~2.0000 at 95.45%).
  const df = Number.isFinite(effectiveDof) && effectiveDof >= 1 ? Math.min(effectiveDof, 1e6) : 1e6;
  const targetBeta = 1 - pTwoTail;

  let lo = 0.0;
  let hi = 1000.0;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const x = df / (df + mid * mid);
    const tailProb = regularizedBeta(x, df / 2, 0.5);
    if (tailProb > targetBeta) {
      lo = mid;
    } else {
      hi = mid;
    }
  }
  return Number(((lo + hi) / 2).toFixed(4));
}

/** Rounds an uncertainty value up/nearest to 2 significant figures per GUM §7.2.6 conventions. */
export function roundUncertainty(value: number, significantDigits: number = 2): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  const abs = Math.abs(value);
  const magnitude = Math.floor(Math.log10(abs));
  const scale = 10 ** (significantDigits - 1 - magnitude);
  return Math.round(value * scale) / scale;
}

export function evaluateUncertaintyBudget(input: {
  readonly targetUnit: string;
  readonly coverageProbabilityPct?: number;
  readonly overrideCoverageFactorK?: number | null;
  readonly hasUnsupportedCovariance?: boolean;
  readonly correlations?: readonly UncertaintyCorrelationPairInput[];
  readonly components: readonly UncertaintyComponentInput[];
}): UncertaintyBudgetEvaluation {
  const targetUnit = input.targetUnit.trim();
  if (!targetUnit) {
    throw new Error('Target measurand unit is required.');
  }
  if (input.hasUnsupportedCovariance) {
    throw new Error(
      'Unsupported non-pairwise or nonlinear covariance flagged: validate externally (e.g. JCGM 101 Monte Carlo) rather than using the analytical linear GUM evaluator.',
    );
  }
  if (input.components.length === 0) {
    throw new Error('At least one uncertainty component is required.');
  }
  const coverageProbabilityPct = input.coverageProbabilityPct ?? 95.45;

  const seenSymbols = new Set<string>();
  const evaluatedRaw = input.components.map((comp) => {
    const symbol = comp.symbol.trim();
    if (!symbol) {
      throw new Error('Every uncertainty component requires a non-empty symbol.');
    }
    if (seenSymbols.has(symbol)) {
      throw new Error(`Duplicate uncertainty component symbol: ${symbol}.`);
    }
    seenSymbols.add(symbol);

    if (!Number.isFinite(comp.inputValue) || comp.inputValue < 0) {
      throw new Error(`Component ${symbol}: inputValue must be finite and >= 0.`);
    }
    const divisor = comp.divisor ?? defaultDivisorForDistribution(comp.distribution);
    if (!Number.isFinite(divisor) || divisor <= 0) {
      throw new Error(`Component ${symbol}: divisor must be finite and > 0.`);
    }
    const sensitivityCoeff = comp.sensitivityCoeff ?? 1;
    if (!Number.isFinite(sensitivityCoeff)) {
      throw new Error(`Component ${symbol}: sensitivityCoeff must be finite.`);
    }
    const dof = comp.degreesOfFreedom ?? null;
    if (dof !== null && (!Number.isFinite(dof) || dof <= 0)) {
      throw new Error(`Component ${symbol}: degreesOfFreedom must be > 0 when finite.`);
    }

    const convertedInput = convertUncertaintyUnit(comp.inputValue, comp.unit, targetUnit);
    const signedStdUnc = sensitivityCoeff * (convertedInput / divisor);
    const stdUnc = Math.abs(signedStdUnc);
    return {
      comp,
      symbol,
      convertedInput,
      divisor,
      sensitivityCoeff,
      dof,
      signedStdUnc,
      stdUnc,
    };
  });

  const rawBySymbol = new Map(evaluatedRaw.map((item) => [item.symbol, item]));
  const seenPairs = new Set<string>();
  const evaluatedCorrelations: EvaluatedUncertaintyCorrelationPair[] = (
    input.correlations ?? []
  ).map((pair) => {
    const symbolA = pair.symbolA.trim();
    const symbolB = pair.symbolB.trim();
    if (!symbolA || !symbolB || symbolA === symbolB) {
      throw new Error('Correlation pair requires two distinct component symbols.');
    }
    const compA = rawBySymbol.get(symbolA);
    const compB = rawBySymbol.get(symbolB);
    if (!compA || !compB) {
      throw new Error(
        `Correlation pair references unknown component symbol (${symbolA}, ${symbolB}).`,
      );
    }
    if (!Number.isFinite(pair.coefficientR) || pair.coefficientR < -1 || pair.coefficientR > 1) {
      throw new Error(
        `Correlation (${symbolA}, ${symbolB}): coefficientR must be finite within [-1, 1].`,
      );
    }
    const canonicalPairKey = [symbolA, symbolB].sort().join('\u0000');
    if (seenPairs.has(canonicalPairKey)) {
      throw new Error(`Duplicate correlation pair for (${symbolA}, ${symbolB}).`);
    }
    seenPairs.add(canonicalPairKey);

    const covContribution = 2 * compA.signedStdUnc * compB.signedStdUnc * pair.coefficientR;
    return {
      symbolA,
      symbolB,
      coefficientR: Number(pair.coefficientR.toFixed(6)),
      covarianceContribution: Number(covContribution.toFixed(12)),
      justification: pair.justification?.trim() || null,
    };
  });

  const varianceSum = evaluatedRaw.reduce((sum, item) => sum + item.stdUnc * item.stdUnc, 0);
  const covarianceVarianceTerm = evaluatedCorrelations.reduce(
    (sum, item) => sum + item.covarianceContribution,
    0,
  );
  const totalVariance = varianceSum + covarianceVarianceTerm;
  if (totalVariance < -1e-18) {
    throw new Error(
      'Inconsistent correlation matrix: total combined variance (sum u_i^2 + covariance) is negative.',
    );
  }
  const combinedUncertainty = Math.sqrt(Math.max(0, totalVariance));

  // Welch-Satterthwaite effective degrees of freedom
  const denominator = evaluatedRaw.reduce((sum, item) => {
    if (item.dof === null || item.stdUnc === 0) return sum;
    return sum + Math.pow(item.stdUnc, 4) / item.dof;
  }, 0);

  const isInfiniteDof = denominator === 0;
  const effectiveDofRaw = isInfiniteDof ? 999999 : Math.pow(combinedUncertainty, 4) / denominator;
  // Conservative truncation toward floor/integer precision per GUM G.4.1
  const effectiveDof = isInfiniteDof
    ? 999999
    : Math.max(1, Math.floor(effectiveDofRaw * 100) / 100);

  const coverageFactorK =
    input.overrideCoverageFactorK !== undefined && input.overrideCoverageFactorK !== null
      ? input.overrideCoverageFactorK
      : studentTCoverageFactor(
          isInfiniteDof ? Number.POSITIVE_INFINITY : Math.floor(effectiveDofRaw),
          coverageProbabilityPct,
        );

  if (!Number.isFinite(coverageFactorK) || coverageFactorK <= 0) {
    throw new Error('Coverage factor k must be > 0.');
  }

  const expandedUncertainty = coverageFactorK * combinedUncertainty;
  const hasCorrelatedComponents = evaluatedCorrelations.length > 0;
  const correlationAssumption = hasCorrelatedComponents
    ? 'JCGM 100:2008 §5.2.2 pairwise covariance applied (u_c^2 = sum u_i^2 + 2*sum u_i*u_j*r_ij). Welch-Satterthwaite v_eff uses approximate component independence unless k is explicitly overridden.'
    : 'Independent input quantities assumed (all pairwise correlation coefficients r_ij = 0 per JCGM 100:2008 §5.1.2).';

  const components: EvaluatedUncertaintyComponent[] = evaluatedRaw.map((item) => ({
    symbol: item.symbol,
    description: item.comp.description.trim(),
    componentType: item.comp.componentType,
    distribution: item.comp.distribution,
    convertedInputValue: Number(item.convertedInput.toFixed(8)),
    unit: targetUnit,
    divisor: Number(item.divisor.toFixed(6)),
    sensitivityCoeff: Number(item.sensitivityCoeff.toFixed(6)),
    degreesOfFreedom: item.dof,
    standardUncertainty: Number(item.stdUnc.toFixed(8)),
    contributionPct:
      varianceSum > 0 ? Number((((item.stdUnc * item.stdUnc) / varianceSum) * 100).toFixed(2)) : 0,
    sourceReference: item.comp.sourceReference?.trim() || null,
  }));

  return {
    targetUnit,
    combinedUncertainty: Number(combinedUncertainty.toFixed(8)),
    effectiveDof,
    isInfiniteDof,
    coverageProbabilityPct,
    coverageFactorK,
    expandedUncertainty: Number(expandedUncertainty.toFixed(8)),
    roundedExpandedUncertainty: roundUncertainty(expandedUncertainty, 2),
    hasCorrelatedComponents,
    covarianceVarianceTerm: Number(covarianceVarianceTerm.toFixed(12)),
    correlationAssumption,
    correlations: evaluatedCorrelations,
    components,
  };
}
