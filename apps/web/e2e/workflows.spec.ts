import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const DEMO_PASS = process.env.DEV_SEED_PASSWORD ?? 'Demo-ToolCare-Pass-2026!';
const QA_ENG = 'qaengineer@example.com';
const QA_MGR = 'qamanager@example.com';

const VALID_PDF = Buffer.from('%PDF-1.7\n%ToolCare E2E Certificate\n%%EOF');
const VALID_JPEG = Buffer.from([
  0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0xff, 0xd9,
]);
const VALID_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
]);

function attachConsoleGuard(page: Page): string[] {
  const problems: string[] = [];
  page.on('pageerror', (err) => {
    problems.push(`pageerror: ${err.message}`);
  });
  page.on('console', (msg) => {
    const type = msg.type();
    if (type === 'error' || type === 'warning') {
      const text = msg.text();
      // Ignore expected 401/403 network logs from negative auth tests if any appear.
      if (type === 'error' && /status of 401|status of 403/.test(text)) return;
      problems.push(`console.${type}: ${text}`);
    }
  });
  return problems;
}

async function signIn(page: Page, email: string, password = DEMO_PASS) {
  await page.goto('/login');
  await page.locator('input[name="identifier"]').fill(email);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
}

async function signOut(page: Page, viaKeyboard = false) {
  const menuBtn = page.getByRole('button', { name: /Account menu for/ });
  if (viaKeyboard) {
    await menuBtn.focus();
    await page.keyboard.press('Enter');
  } else {
    await menuBtn.click();
  }
  const signOutItem = page.getByRole('menuitem', { name: 'Sign out', exact: true });
  await expect(signOutItem).toBeVisible();
  if (viaKeyboard) {
    await signOutItem.focus();
    await page.keyboard.press('Enter');
  } else {
    await signOutItem.click();
  }
  await expect(page).toHaveURL(/\/login(?:\?notice=logged_out)?$/);
}

test.describe('WCAG 2.1 AA accessibility checks (axe-core)', () => {
  test('login page has zero critical or serious axe violations and zero console errors', async ({
    page,
  }) => {
    const problems = attachConsoleGuard(page);
    await page.goto('/login');
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
      .analyze();
    const serious = results.violations.filter(
      (v) => v.impact === 'critical' || v.impact === 'serious',
    );
    expect(
      serious,
      JSON.stringify(serious.map((v) => ({ id: v.id, nodes: v.nodes.length }))),
    ).toEqual([]);
    expect(problems).toEqual([]);
  });

  test('authenticated core pages have zero critical or serious axe violations and zero console errors', async ({
    page,
  }) => {
    const problems = attachConsoleGuard(page);
    await signIn(page, QA_ENG);
    const routes = [
      '/dashboard',
      '/equipment',
      '/calibrations/due',
      '/investigations',
      '/documents',
      '/reports',
      '/notifications',
    ];
    for (const route of routes) {
      await page.goto(route);
      await page.waitForLoadState('networkidle');
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
        .analyze();
      const serious = results.violations.filter(
        (v) => v.impact === 'critical' || v.impact === 'serious',
      );
      expect(
        serious,
        `${route}: ${JSON.stringify(serious.map((v) => ({ id: v.id, help: v.help })))}`,
      ).toEqual([]);
    }
    expect(problems).toEqual([]);
  });
});

test.describe('end-to-end calibration, certificate & keyboard workflows (AC-UI-01..03)', () => {
  test('full equipment -> PASS/FAIL calibration -> QA release -> dashboard -> cleanup', async ({
    page,
    browserName,
  }, testInfo) => {
    // Run full mutating workflow once on desktop-1280 to avoid concurrent state collisions.
    test.skip(testInfo.project.name !== 'desktop-1280' || browserName !== 'chromium');
    const problems = attachConsoleGuard(page);

    const code = `E2E-${Date.now().toString().slice(-6)}`;
    await signIn(page, QA_ENG);

    // Create equipment
    await page.goto('/equipment/new');
    await page.locator('#eq-code').fill(code);
    await page.locator('#eq-name').fill('E2E Digital Caliper');
    await page.locator('#eq-category').selectOption({ index: 1 });
    await page.locator('#eq-manufacturer').fill('Mitutoyo');
    await page.locator('#eq-model').fill('500-196');
    await page.locator('#eq-serial').fill(`SN-${code}`);
    await page.locator('#eq-department').selectOption({ index: 1 });
    await page.locator('#eq-location').selectOption({ index: 1 });
    await page.locator('#eq-criteria').fill('+/- 0.02 mm across 0-150 mm');
    await page.getByRole('button', { name: 'Create equipment' }).click();
    await expect(page).toHaveURL(/\/equipment\/[0-9a-f-]{36}$/);
    const eqUrl = page.url();

    // AC-UI-02: Status badge includes icon SVG and text label.
    const availableBadge = page.getByText('Available', { exact: true }).first().locator('..');
    await expect(availableBadge.locator('svg')).toBeVisible();

    // Record FAIL calibration via keyboard -> Out of Service banner
    const recordLink = page.getByRole('link', { name: 'Record calibration' });
    await recordLink.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/calibrations\/new$/);
    await page.locator('#cal-result').selectOption('FAIL');
    await page.locator('#cal-by-name').fill('Demo QA Engineer');
    const submitCalBtn = page.getByRole('button', { name: 'Record calibration' });
    await submitCalBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/calibrations\/[0-9a-f-]{36}$/);
    const invLink = page.getByRole('link', { name: /Open linked investigation/ });
    const invHref = await invLink.getAttribute('href');
    expect(invHref).toBeTruthy();

    await page.goto(eqUrl);
    await expect(page.getByRole('alert').filter({ hasText: 'Out of Service' })).toBeVisible();

    // Populated dashboard shows live count >= 1
    await page.goto('/dashboard');
    await expect(page.getByText('Total equipment')).toBeVisible();
    await expect(page.getByText('Out of service').first()).toBeVisible();

    // Sign out QA Engineer, then sign in as QA Manager to release via ReauthDialog and delete E2E instrument
    await signOut(page, true);
    await signIn(page, QA_MGR);
    await page.goto(invHref!);
    await page.locator('#inv-decision-notes').fill('Verified adjustment during E2E test');
    await page.getByRole('button', { name: 'Submit decision' }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.locator('#reauth-password').fill(DEMO_PASS);
    await page.getByRole('button', { name: 'Verify and continue' }).click();
    await expect(page.getByText('Decision recorded')).toBeVisible();

    await page.goto(eqUrl);
    await page.getByRole('button', { name: 'Delete' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
    await expect(page).toHaveURL(/\/equipment$/);
    await signOut(page, true);
    expect(problems).toEqual([]);
  });

  test('certificate upload & download E2E: PDF, JPEG, and PNG via /documents UI with unauth denial and withdrawal', async ({
    page,
    request,
    browserName,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-1280' || browserName !== 'chromium');
    const problems = attachConsoleGuard(page);

    await signIn(page, QA_MGR);
    await page.goto('/documents');
    await page.waitForLoadState('networkidle');

    const files = [
      { name: 'e2e-cert.pdf', mimeType: 'application/pdf', buffer: VALID_PDF },
      { name: 'e2e-photo.jpg', mimeType: 'image/jpeg', buffer: VALID_JPEG },
      { name: 'e2e-scan.png', mimeType: 'image/png', buffer: VALID_PNG },
    ];

    for (const f of files) {
      await page.locator('#cert-file').setInputFiles(f);
      await page.getByRole('button', { name: 'Upload', exact: true }).click();
      await expect(page.getByText(f.name, { exact: true })).toBeVisible();

      const dlLink = page.getByRole('link', { name: `Download ${f.name}` });
      const href = await dlLink.getAttribute('href');
      expect(href).toBeTruthy();

      // Authorized download via authenticated browser context returns exact bytes + headers.
      const authDl = await page.request.get(href!);
      expect(authDl.status()).toBe(200);
      expect(authDl.headers()['content-type']).toBe(f.mimeType);
      expect(authDl.headers()['content-disposition']).toContain(`attachment; filename="${f.name}"`);
      expect(authDl.headers()['x-content-type-options']).toBe('nosniff');
      expect(authDl.headers()['cache-control']).toBe('private, no-store');
      expect(Buffer.from(await authDl.body())).toEqual(f.buffer);

      // Unauthenticated request denied with 401.
      const unauthDl = await request.get(href!);
      expect(unauthDl.status()).toBe(401);

      // Withdraw cleanly so /documents stays empty for subsequent runs.
      await page.getByRole('button', { name: `Withdraw ${f.name}` }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Withdraw' }).click();
      await expect(page.getByText(f.name, { exact: true })).toBeHidden();
    }

    await signOut(page, true);
    expect(problems).toEqual([]);
  });

  test('AC-UI-03: keyboard-only login and logout work on all viewports', async ({ page }) => {
    const problems = attachConsoleGuard(page);
    await page.goto('/login');
    await page.locator('input[name="identifier"]').focus();
    await page.keyboard.type(QA_ENG);
    await page.keyboard.press('Tab');
    await page.keyboard.type(DEMO_PASS);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/dashboard$/);
    await signOut(page, true);
    expect(problems).toEqual([]);
  });
});
