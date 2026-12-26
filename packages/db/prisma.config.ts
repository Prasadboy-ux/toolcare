import path from 'node:path';
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

// The repository-level .env is the single source of local configuration.
config({ path: path.resolve(import.meta.dirname, '../../.env'), quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  datasource: {
    // Migrations run as the schema owner. The running application uses DATABASE_URL instead.
    url: process.env.MIGRATION_DATABASE_URL ?? '',
  },
});
