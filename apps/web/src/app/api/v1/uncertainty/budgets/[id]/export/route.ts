import { buildCsv, isUuid } from '@toolcare/domain';
import { AppError, defineApiRoute } from '@/server/route-guard';
import { getUncertaintyBudgetById } from '@/server/uncertainty-service';

/** Exportable ISO/IEC 17025 §7.6 / ILAC P14 uncertainty budget report (CSV or JSON). */
export const GET = defineApiRoute<{ id: string }>(
  { auth: 'session', permission: 'uncertainty:read' },
  async ({ request, params, requestId }) => {
    if (!isUuid(params.id)) throw new AppError('NOT_FOUND');
    const budget = await getUncertaintyBudgetById(params.id);
    const url = new URL(request.url);
    const format = url.searchParams.get('format')?.toLowerCase() ?? 'csv';

    if (format === 'json') {
      return Response.json(
        { data: budget, exportedAt: new Date().toISOString() },
        {
          headers: {
            'Content-Disposition': `attachment; filename="uncertainty-${budget.budgetCode}-v${budget.versionNumber}.json"`,
            'Cache-Control': 'no-store',
            'X-Request-Id': requestId,
          },
        },
      );
    }

    const headers = [
      'Budget Code',
      'Version',
      'Status',
      'Measurand',
      'Target Unit',
      'Method Procedure Ref',
      'Combined Uncertainty uc',
      'Effective DOF v_eff',
      'Coverage Probability (%)',
      'Coverage Factor k',
      'Expanded Uncertainty U',
      'Correlation Assumption',
      'Correlation Pairs JSON',
      'Approved By',
      'Component Symbol',
      'Component Description',
      'Type',
      'Distribution',
      'Input Value',
      'Component Unit',
      'Divisor',
      'Sensitivity Coeff',
      'DOF',
      'Standard Uncertainty u_i',
      'Contribution (%)',
      'Source Reference',
    ];

    const corrJson = budget.correlations.length > 0 ? JSON.stringify(budget.correlations) : '[]';
    const rows = budget.components.map((c) => [
      budget.budgetCode,
      String(budget.versionNumber),
      budget.status,
      budget.measurand,
      budget.unit,
      budget.methodProcedureRef,
      String(budget.combinedUncertainty),
      String(budget.effectiveDof),
      String(budget.coverageProbabilityPct),
      String(budget.coverageFactorK),
      String(budget.expandedUncertainty),
      budget.correlationAssumption,
      corrJson,
      budget.approvedByName ?? 'PENDING_APPROVAL',
      c.symbol,
      c.description,
      c.componentType,
      c.distribution,
      String(c.inputValue),
      c.unit,
      String(c.divisor),
      String(c.sensitivityCoeff),
      c.degreesOfFreedom !== null ? String(c.degreesOfFreedom) : 'INF',
      String(c.standardUncertainty),
      String(c.contributionPct),
      c.sourceReference ?? '',
    ]);

    const csv = buildCsv(headers, rows);
    return new Response(csv, {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="uncertainty-${budget.budgetCode}-v${budget.versionNumber}.csv"`,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'no-store',
        'X-Request-Id': requestId,
      },
    });
  },
);
