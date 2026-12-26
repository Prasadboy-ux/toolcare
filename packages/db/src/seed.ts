import { hash } from '@node-rs/argon2';
import { newUuidV7, type RoleName } from '@toolcare/domain';
import { config } from 'dotenv';
import path from 'node:path';
import { createPrismaClient } from './index';
import { seedRbacAndSettings } from './seed-core';

config({ path: path.resolve(import.meta.dirname, '../../../.env'), quiet: true });

// Development-only fictional seed (never real company data, example.com emails).
// Password is read from DEV_SEED_PASSWORD or generated at runtime and printed once if unset.
const DEMO_USERS: readonly { username: string; email: string; fullName: string; role: RoleName }[] =
  [
    {
      username: 'superadmin',
      email: 'superadmin@example.com',
      fullName: 'Demo Super Admin',
      role: 'SUPER_ADMIN',
    },
    { username: 'admin', email: 'admin@example.com', fullName: 'Demo Admin', role: 'ADMIN' },
    {
      username: 'qamanager',
      email: 'qamanager@example.com',
      fullName: 'Demo QA Manager',
      role: 'QA_MANAGER',
    },
    {
      username: 'qaengineer',
      email: 'qaengineer@example.com',
      fullName: 'Demo QA Engineer',
      role: 'QA_ENGINEER',
    },
    {
      username: 'technician',
      email: 'technician@example.com',
      fullName: 'Demo Technician',
      role: 'TECHNICIAN',
    },
    { username: 'viewer', email: 'viewer@example.com', fullName: 'Demo Viewer', role: 'VIEWER' },
  ];

async function main(): Promise<void> {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run development seed in production.');
  }
  const url = process.env.MIGRATION_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL or MIGRATION_DATABASE_URL must be set.');

  const db = createPrismaClient(url);
  try {
    const roleIds = await seedRbacAndSettings(
      db,
      process.env.COMPANY_NAME ?? 'Demo Manufacturing Co',
    );

    let qaDept = await db.department.findUnique({ where: { code: 'DEMO-QA' } });
    if (!qaDept) {
      qaDept = await db.department.create({
        data: { id: newUuidV7(), code: 'DEMO-QA', name: 'Quality Assurance (Demo)' },
      });
    }
    let prodDept = await db.department.findUnique({ where: { code: 'DEMO-PROD' } });
    if (!prodDept) {
      prodDept = await db.department.create({
        data: { id: newUuidV7(), code: 'DEMO-PROD', name: 'Production (Demo)' },
      });
    }

    const demoLocations = [
      {
        code: 'DEMO-LAB-1',
        name: 'Metrology Lab 1 (Demo)',
        description: 'Temperature-controlled lab',
      },
      { code: 'DEMO-FLOOR-A', name: 'Production Floor A (Demo)', description: 'Machining bay A' },
    ];
    for (const loc of demoLocations) {
      await db.location.upsert({
        where: { code: loc.code },
        update: {},
        create: { id: newUuidV7(), ...loc },
      });
    }

    const demoCategories = [
      {
        code: 'DEMO-CALIPER',
        name: 'Calipers (Demo)',
        description: 'Digital and vernier calipers',
      },
      {
        code: 'DEMO-MICRO',
        name: 'Micrometers (Demo)',
        description: 'Outside and depth micrometers',
      },
    ];
    for (const cat of demoCategories) {
      await db.equipmentCategory.upsert({
        where: { code: cat.code },
        update: {},
        create: { id: newUuidV7(), ...cat },
      });
    }

    const seedPassword = process.env.DEV_SEED_PASSWORD ?? 'Demo-ToolCare-Pass-2026!';
    const passwordHash = await hash(seedPassword, {
      memoryCost: 19_456,
      timeCost: 2,
      outputLen: 32,
      parallelism: 1,
    });

    for (const demo of DEMO_USERS) {
      const existing = await db.user.findUnique({ where: { email: demo.email } });
      if (existing) continue;
      const roleId = roleIds.get(demo.role)!;
      const user = await db.user.create({
        data: {
          id: newUuidV7(),
          username: demo.username,
          email: demo.email,
          fullName: demo.fullName,
          passwordHash,
          status: 'ACTIVE',
          roleId,
          departmentId: demo.role === 'VIEWER' ? prodDept.id : qaDept.id,
          mfaEnabled: false,
        },
      });
      await db.passwordHistory.create({
        data: { id: newUuidV7(), userId: user.id, passwordHash },
      });
      if (demo.role === 'QA_MANAGER' && !qaDept.headUserId) {
        await db.department.update({
          where: { id: qaDept.id },
          data: { headUserId: user.id },
        });
      }
      if (demo.role === 'VIEWER' && !prodDept.headUserId) {
        await db.department.update({
          where: { id: prodDept.id },
          data: { headUserId: user.id },
        });
      }
    }

    process.stdout.write('Development RBAC, settings, demo departments and demo users seeded.\n');
  } finally {
    await db.$disconnect();
  }
}

await main();
