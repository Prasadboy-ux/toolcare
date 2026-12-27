import { z } from 'zod';
import { isIsoDate } from '@toolcare/domain';
import {
  createInternalAudit,
  createManagementReview,
  createRiskEntry,
  listGovernanceData,
} from '@/server/qms-governance-service';
import { defineApiRoute, parseJsonBody } from '@/server/route-guard';

const createSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('RISK'),
    riskCode: z.string().trim().min(2).max(60),
    title: z.string().trim().min(2).max(200),
    category: z.string().trim().min(2).max(80),
    description: z.string().trim().min(5).max(3000),
    likelihood: z.number().int().min(1).max(5),
    impact: z.number().int().min(1).max(5),
    mitigationPlan: z.string().trim().min(5).max(3000),
    reviewDate: z.string().refine(isIsoDate, 'invalid_iso_date').nullable().optional(),
  }),
  z.object({
    kind: z.literal('INTERNAL_AUDIT'),
    auditCode: z.string().trim().min(2).max(60),
    title: z.string().trim().min(2).max(200),
    scopeClauses: z.array(z.string().max(20)).min(1),
    scheduledDate: z.string().refine(isIsoDate, 'invalid_iso_date'),
    summary: z.string().trim().max(3000).nullable().optional(),
  }),
  z.object({
    kind: z.literal('MANAGEMENT_REVIEW'),
    reviewCode: z.string().trim().min(2).max(60),
    title: z.string().trim().min(2).max(200),
    meetingDate: z.string().refine(isIsoDate, 'invalid_iso_date'),
    attendeesSummary: z.string().trim().min(2).max(2000),
    inputsSummary: z.string().trim().min(2).max(3000),
    outputsSummary: z.string().trim().min(2).max(3000),
    improvementDecisions: z.string().trim().max(3000).nullable().optional(),
    resourceDecisions: z.string().trim().max(3000).nullable().optional(),
  }),
]);

export const GET = defineApiRoute(
  { auth: 'session', permission: 'governance:read' },
  async ({ requestId }) => {
    const data = await listGovernanceData();
    return Response.json(
      { data },
      { headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);

export const POST = defineApiRoute(
  { auth: 'session', permission: 'governance:manage' },
  async ({ request, session, ipAddress, requestId }) => {
    const body = await parseJsonBody(request, createSchema);
    const actor = { id: session.user.id, ipAddress, requestId };
    const data =
      body.kind === 'RISK'
        ? await createRiskEntry(actor, body)
        : body.kind === 'INTERNAL_AUDIT'
          ? await createInternalAudit(actor, body)
          : await createManagementReview(actor, body);
    return Response.json(
      { data },
      { status: 201, headers: { 'Cache-Control': 'no-store', 'X-Request-Id': requestId } },
    );
  },
);
