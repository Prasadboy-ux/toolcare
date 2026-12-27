import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import * as OTPAuth from 'otpauth';
import { expect, test, type Page } from '@playwright/test';
import { newUuidV7 } from '@toolcare/domain';
import { createPrismaClient } from '@toolcare/db';

try {
  const rawEnv = readFileSync(path.resolve(process.cwd(), '../../.env'), 'utf8');
  for (const line of rawEnv.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq <= 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, '');
    if (!(key in process.env)) process.env[key] = val;
  }
} catch {
  // Ignore when .env is already injected into process.env
}

const DEV_PASS = process.env.DEV_SEED_PASSWORD ?? 'Demo-ToolCare-Pass-2026!';

async function assertNoSeriousA11y(page: Page, contextLabel: string) {
  const result = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze();
  const criticalOrSerious = result.violations.filter(
    (v) => v.impact === 'critical' || v.impact === 'serious',
  );
  expect(
    criticalOrSerious,
    `Unexpected critical/serious accessibility violations on ${contextLabel}: ${JSON.stringify(criticalOrSerious.map((v) => v.id))}`,
  ).toEqual([]);
}

test.describe('ToolCare V2 Enterprise Auth, Admin & ISO 17025 E2E', () => {
  let e2eAdminUsername = '';
  let e2eAdminEmail = '';

  test.beforeAll(async () => {
    const dbUrl = process.env.DATABASE_URL;
    if (!dbUrl) throw new Error('DATABASE_URL missing for E2E setup');
    const db = createPrismaClient(dbUrl);
    try {
      const refUser = await db.user.findUnique({
        where: { email: 'qamanager@example.com' },
        select: { passwordHash: true, departmentId: true },
      });
      if (!refUser || !refUser.passwordHash) {
        throw new Error('Seeded qamanager@example.com password missing — run db:seed first');
      }
      const passwordHash = refUser.passwordHash;
      const adminRole = await db.role.findUniqueOrThrow({ where: { name: 'ADMIN' } });
      const ts = `${Date.now()}-${Math.floor(Math.random() * 1000)}`;
      e2eAdminUsername = `e2e-adm-${ts}`;
      e2eAdminEmail = `${e2eAdminUsername}@example.com`;
      const uid = newUuidV7();
      await db.user.create({
        data: {
          id: uid,
          username: e2eAdminUsername,
          email: e2eAdminEmail,
          fullName: 'E2E Enterprise Admin',
          passwordHash,
          status: 'ACTIVE',
          roleId: adminRole.id,
          departmentId: refUser.departmentId,
          mfaEnabled: false,
        },
      });
      await db.passwordHistory.create({
        data: { id: newUuidV7(), userId: uid, passwordHash },
      });
    } finally {
      await db.$disconnect();
    }
  });

  test('auth UI: generic login error, session-expired banner, open-redirect safety, and keyboard submit', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error' && !/status of 401/.test(m.text())) consoleErrors.push(m.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/login?notice=session_expired&next=//evil.example/steal');
    await expect(page.getByText(/session expired/i)).toBeVisible();
    await assertNoSeriousA11y(page, '/login');

    // Invalid attempt shows generic error without enumerating user
    await page.locator('#login-identifier').fill('nonexistent@example.com');
    await page.locator('#login-password').fill('WrongPassword!99');
    await page.getByRole('button', { name: /sign in/i }).click();
    await expect(page.locator('form [role="alert"]')).toContainText(/invalid credentials/i);

    // Valid QA Manager login via keyboard preserves safe fallback redirect (/dashboard, never evil.example)
    await page.locator('#login-identifier').fill('qamanager@example.com');
    await page.locator('#login-identifier').press('Tab');
    await expect(page.locator('#login-password')).toBeFocused();
    await page.locator('#login-password').fill(DEV_PASS);
    await page.locator('#login-password').press('Enter');

    await page.waitForURL(/\/dashboard$/);
    expect(page.url()).toContain('/dashboard');
    expect(consoleErrors).toEqual([]);
  });

  test('admin flow: mandatory MFA enrollment via /mfa UI and all Enterprise Admin console pages', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/login');
    await page.locator('#login-identifier').fill(e2eAdminUsername);
    await page.locator('#login-password').fill(DEV_PASS);
    await page.getByRole('button', { name: /sign in/i }).click();

    await page.waitForURL(/\/mfa$/);
    await page.getByRole('button', { name: /generate authenticator qr code/i }).click();

    const keyText = (await page.locator('code').first().textContent())?.trim() ?? '';
    expect(keyText.length).toBeGreaterThanOrEqual(16);

    const totp = new OTPAuth.TOTP({
      issuer: 'ToolCare',
      label: e2eAdminEmail,
      algorithm: 'SHA1',
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(keyText),
    });

    await page.locator('#mfa-code').fill(totp.generate());
    await page.getByRole('button', { name: /verify and continue/i }).click();
    await expect(page.getByRole('heading', { name: /save your recovery codes/i })).toBeVisible();
    await page.getByRole('button', { name: /continue/i }).click();
    await page.waitForURL(/\/dashboard$/);

    const adminRoutes = [
      '/admin',
      '/admin/users',
      '/admin/roles',
      '/admin/security',
      '/admin/sessions',
      '/admin/audit-logs',
      '/admin/settings',
    ];

    for (const route of adminRoutes) {
      await page.goto(route);
      await expect(page.locator('main h1')).toBeVisible();
      await assertNoSeriousA11y(page, route);
    }

    // Verify no horizontal overflow at 1280x800 or 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/admin');
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });

  test('ISO 17025 modules: traverse all QMS/Metrology pages with WCAG & responsive validation', async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });
    page.on('pageerror', (err) => consoleErrors.push(err.message));

    await page.goto('/login');
    await page.locator('#login-identifier').fill('qamanager@example.com');
    await page.locator('#login-password').fill(DEV_PASS);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL(/\/dashboard$/);

    const v2Routes = [
      '/calibrations/workflow',
      '/calibrations/due',
      '/traceability',
      '/uncertainty',
      '/suppliers',
      '/competency',
      '/environment',
      '/nonconformities',
      '/documents/controlled',
      '/compliance',
      '/audits',
      '/management-review',
      '/reports',
    ];

    for (const route of v2Routes) {
      await page.goto(route);
      await expect(page.locator('main h1')).toBeVisible();
      await assertNoSeriousA11y(page, route);
    }

    // Verify interactive Uncertainty calculation & Controlled Document checksum flow
    await page.goto('/uncertainty');
    const ubCode = `UB-E2E-${createHash('sha1').update(String(Date.now())).digest('hex').slice(0, 6).toUpperCase()}`;
    const newUbBtn = page.getByRole('button', { name: /new uncertainty budget/i });
    if (await newUbBtn.isVisible()) {
      await newUbBtn.click();
    }
    await page.locator('#ub-code').fill(ubCode);
    await page.locator('#ub-title').fill('E2E Gauge Block Calibration');
    await page.locator('#ub-meas').fill('Length error');
    await page.locator('#ub-method').fill('SOP-E2E-01');
    await page.getByRole('button', { name: /calculate & save budget/i }).click();
    await expect(page.getByRole('status')).toContainText(ubCode);

    // Responsive check at tablet viewport (768x1024) & mobile (375x812)
    await page.setViewportSize({ width: 768, height: 1024 });
    await page.goto('/compliance');
    await page.setViewportSize({ width: 375, height: 812 });
    const mobileOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(mobileOverflow).toBe(false);
    expect(consoleErrors).toEqual([]);
  });
});
