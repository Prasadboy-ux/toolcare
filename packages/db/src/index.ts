import { PrismaPg } from '@prisma/adapter-pg';
import pg from 'pg';
import { Prisma, PrismaClient } from './generated/prisma/client';

/**
 * Creates a Prisma client for the given connection string.
 *
 * The application must connect as the low-privilege `toolcare_app` role (no DDL, no UPDATE or
 * DELETE on append-only tables). Never pass the migration role's URL here.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

/** Creates a dedicated non-pooled pg.Client (e.g., for session-scoped PostgreSQL advisory locks). */
export function createPgClient(connectionString: string): pg.Client {
  return new pg.Client({ connectionString });
}

export { Prisma, PrismaClient };
export { seedIsoComplianceRegister, seedRbacAndSettings } from './seed-core';
export type {
  CalibrationStage,
  CalibrationWorkflowMode,
  CapaStatus,
  ComplaintStatus,
  ControlledDocType,
  DocumentRevisionStatus,
  InternalAuditStatus,
  IsoApplicabilityMode,
  IsoComplianceStatus,
  ManagementReviewStatus,
  NonconformityStatus,
  ProbabilityDistribution,
  RiskStatus,
  SessionState,
  SupplierQualificationStatus,
  TraceabilityVerificationStatus,
  UncertaintyComponentType,
  UserStatus,
} from './generated/prisma/client';
