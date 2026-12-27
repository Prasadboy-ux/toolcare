# ToolCare V2 — Measurement Uncertainty Validation Report

> **Methodological Basis:** Pure numerical evaluation engine in [uncertainty.ts](file:///d:/learning/tool-care/packages/domain/src/uncertainty.ts) aligned with **JCGM 100:2008 (GUM)**, **ILAC P14:09/2020** (calibration uncertainty), and **ILAC G17:01/2021** (testing uncertainty). ToolCare never fabricates default uncertainty values and preserves versioned approved budgets (`DRAFT` -> `APPROVED` -> `REVISED`) via PostgreSQL lock triggers (`trg_uncertainty_budgets_lock`, `trg_uncertainty_components_lock`).

---

## 1. Mathematical Implementation & Numerical Controls

| Feature                                   | Implementation in `packages/domain/src/uncertainty.ts`                                                                                                                                                                  | Validation Safeguard                                                                                  |
| ----------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| **Type A & Type B Components**            | `UncertaintyComponentInput` accepts `TYPE_A` / `TYPE_B`, explicit `inputValue`, `unit`, optional `divisor`, `sensitivityCoeff`, `degreesOfFreedom`, and `sourceReference`                                               | Rejects non-finite/negative `inputValue`, divisor `<= 0`, DOF `<= 0` when finite                      |
| **Probability Distributions**             | `defaultDivisorForDistribution()`: `RECTANGULAR` ($\sqrt{3}$), `TRIANGULAR` ($\sqrt{6}$), `U_SHAPED` ($\sqrt{2}$), `NORMAL` / `STUDENT_T` / `LOG_NORMAL` ($1$, or explicit user divisor e.g. $2$ for certificate $k=2$) | Allows documented custom divisors/sensitivity coefficients rather than hardcoding uniform multipliers |
| **Unit Conversion (`UNIT_REGISTRY`)**     | `convertUncertaintyUnit()` converts registered dimensions (`length`, `mass`, `temp_interval`, `pressure`, `voltage`, `resistance`, `ratio`) via exact SI factors                                                        | Throws explicit error on unknown units or cross-dimension mismatch (e.g. `mm` vs `kg`)                |
| **Combined Standard Uncertainty ($u_c$)** | $u_c = \sqrt{\sum_i (                                                                                                                                                                                                   | c_i                                                                                                   | \cdot (x_i / d_i))^2}$ + variance share `contributionPct` per component | Verified finite inputs, deterministic 8-decimal precision |
| **Welch-Satterthwaite $v\_{\text{eff}}$** | $v_{\text{eff}} = u_c^4 / \sum_i (u_i^4 / \nu_i)$ (truncated per GUM G.4.1 via `Math.floor(effectiveDofRaw * 100) / 100`; infinite DOF capped at `999999` with `isInfiniteDof: true`)                                   | Exact handling when all components have $\nu_i = \infty$                                              |
| **Student-$t$ Coverage Factor ($k$)**     | `studentTCoverageFactor()` inverts two-tailed Student-$t$ CDF using regularized incomplete beta $I_x(a,b)$ (`betacf()` continued fraction + bisection to 4 decimal places)                                              | Rejects coverage probabilities outside `(50, 99.999)`% and supports explicit documented override `k`  |
| **Rounding (`roundUncertainty`)**         | Rounds expanded uncertainty $U = k \cdot u_c$ to 2 significant figures per GUM §7.2.6 conventions                                                                                                                       | Tested deterministically (`0.01234` -> `0.012`)                                                       |

---

## 2. Independent Reference Validation Test Cases ([uncertainty.test.ts](file:///d:/learning/tool-care/packages/domain/src/uncertainty.test.ts))

All **4/4 tests** passed in `@toolcare/domain` (`38ms` in final post-edit run):

1. **Known Student-$t$ Critical Quantiles (95% & 95.45%):**
   - $\nu = 1, 95\%$: matches $12.7062$ (`toBeCloseTo(..., 2)`)
   - $\nu = 5, 95\%$: matches $2.5706$
   - $\nu = 10, 95\%$: matches $2.2281$
   - $\nu = \infty, 95\%$: matches $1.96$; $\nu = \infty, 95.45\%$: matches $2.00$
2. **JCGM 100:2008 / NIST Multi-Component Calibration Budget (`mm` target with `um` input):**
   - Components: `u_rep` Type A Normal ($0.004\,\text{mm}, \nu=9$), `u_res` Type B Rectangular ($5\,\mu\text{m}$ -> $0.005\,\text{mm}, d=\sqrt{3}$), `u_ref` Type B Normal ($0.002\,\text{mm}, d=2, \nu=\infty$)
   - Verified analytical result: $u_c \approx 0.00503322\,\text{mm}$ (`toBeCloseTo(..., 6)`), $v_{\text{eff}} \in (22, 23)$, $k \approx t_{22, 95.45\%}$, component variance shares sum to `100%`
3. **SI Unit Conversion & Dimension Safety:** Verified `12 mm -> 0.012 m`, `250 um -> 0.25 mm`, and error throw for `mm -> kg`
4. **Input Boundaries & Rounding:** Verified negative uncertainty rejection and `roundUncertainty(0.01234, 2) === 0.012`

---

## 3. Lifecycle, Immutability & Export Evidence

- **DB Trigger Protection & Reproducibility (`v2-qms-guards.integration.test.ts`, `ISO-03`):**
  - Budgets start in `DRAFT` (editable components permitted by `toolcare_app`); once approved (`POST /api/v1/uncertainty/budgets/[id]/approve` with step-up reauth), PostgreSQL triggers raise SQLSTATE `P0001` on any attempted `UPDATE`/`DELETE` to the budget or its components. Revisions fork a new version (`POST /api/v1/uncertainty/budgets/[id]/revise`) while preserving approved history.
- **Exports & UI:** Verified CSV/JSON budget export (`GET /api/v1/uncertainty/budgets/[id]/export`) and interactive Playwright `/uncertainty` budget creation (`v2-enterprise.spec.ts`).
