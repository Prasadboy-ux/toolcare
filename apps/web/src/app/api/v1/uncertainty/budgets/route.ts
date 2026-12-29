import { z } from 'zod';
import { PROBABILITY_DISTRIBUTIONS, UNCERTAINTY_COMPONENT_TYPES } from '@toolcare/domain';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';
import { createUncertaintyBudget, listUncertaintyBudgets } from '@/server/uncertainty-service';

const componentSchema = z.object({
  symbol: z.string().trim().min(1).max(30),
  description: z.string().trim().min(2).max(200),
  componentType: z.enum(UNCERTAINTY_COMPONENT_TYPES),
  distribution: z.enum(PROBABILITY_DISTRIBUTIONS),
  inputValue: z.number().finite().min(0),
  unit: z.string().trim().min(1).max(40),
  divisor: z.number().finite().positive().nullable().optional(),
  sensitivityCoeff: z.number().finite().optional(),
  degreesOfFreedom: z.number().int().positive().nullable().optional(),
  sourceReference: z.string().trim().max(200).nullable().optional(),
});

const correlationSchema = z.object({
  symbolA: z.string().trim().min(1).max(30),
  symbolB: z.string().trim().min(1).max(30),
  coefficientR: z.number().finite().min(-1).max(1),
  justification: z.string().trim().max(250).nullable().optional(),
});

const createSchema = z.object({
  budgetCode: z.string().trim().min(2).max(60),
  title: z.string().trim().min(2).max(200),
  measurand: z.string().trim().min(1).max(150),
  unit: z.string().trim().min(1).max(40),
  equipmentId: z.uuid().nullable().optional(),
  calibrationRecordId: z.uuid().nullable().optional(),
  methodProcedureRef: z.string().trim().min(2).max(150),
  calculationMethodology: z.string().trim().min(2).max(2000),
  coverageProbabilityPct: z.number().min(68).max(99.9).optional(),
  overrideCoverageFactorK: z.number().positive().max(20).nullable().optional(),
  hasUnsupportedCovariance: z.boolean().optional(),
  correlations: z.array(correlationSchema).max(60).optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  components: z.array(componentSchema).min(1).max(40),
});

export const GET = defineApiRoute(
  { auth: 'session', permission: 'uncertainty:read' },
  async ({ requestId }) => {
    const data = await listUncertaintyBudgets();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'uncertainty:create' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const data = await createUncertaintyBudget({ id: session.user.id, ipAddress, requestId }, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
