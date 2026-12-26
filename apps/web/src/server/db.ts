import { createPrismaClient, type PrismaClient } from '@toolcare/db';
import { getEnv } from './env';

const globalForDb = globalThis as unknown as { toolcareDb?: PrismaClient };

/**
 * One Prisma client per process, connected as the low-privilege application role.
 * Only parameterized access is allowed (SEC-05): `$queryRawUnsafe` and `$executeRawUnsafe`
 * are banned by lint.
 */
export function getDb(): PrismaClient {
  globalForDb.toolcareDb ??= createPrismaClient(getEnv().DATABASE_URL);
  return globalForDb.toolcareDb;
}
