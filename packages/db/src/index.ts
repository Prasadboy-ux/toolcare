import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from './generated/prisma/client';

/**
 * Creates a Prisma client for the given connection string.
 *
 * The application must connect as the low-privilege `toolcare_app` role (no DDL, no UPDATE or
 * DELETE on append-only tables). Never pass the migration role's URL here.
 */
export function createPrismaClient(connectionString: string): PrismaClient {
  return new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
}

export { PrismaClient };
export type { Prisma } from './generated/prisma/client';
