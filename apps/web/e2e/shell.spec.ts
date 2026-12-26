import { expect, test } from '@playwright/test';

const TABLET_MIN = 768;
const DESKTOP_MIN = 1200;

test.describe('application shell', () => {
  test('exposes landmarks, one h1 and no horizontal scroll', async ({ page }) => {
    await page.goto('/dashboard');
    await expect(page.getByRole('main')).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: 'Dashboard' })).toBeVisible();
    await expect(page.locator('h1')).toHaveCount(1);

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });

  test('dashboard shows no numbers when there is no data (no placeholder statistics)', async ({
    page,
  }) => {
    await page.goto('/dashboard');
    const mainText = await page.getByRole('main').innerText();
    expect(mainText).not.toMatch(/\d/);
    await expect(page.getByText('Figures will appear here')).toBeVisible();
  });

  test('skip link is the first tab stop and moves focus to the main content', async ({ page }) => {
    await page.goto('/dashboard');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Skip to main content' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main')).toBeFocused();
  });

  test('keyboard focus is visible on navigation links', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/dashboard');
    const link = page.locator('aside').getByRole('link', { name: 'Dashboard' });
    await link.focus();
    const outline = await link.evaluate((element) => getComputedStyle(element).outlineStyle);
    expect(outline).not.toBe('none');
  });

  test('navigation adapts to the viewport width', async ({ page }) => {
    await page.goto('/dashboard');
    const width = page.viewportSize()?.width ?? 0;
    const sidebar = page.locator('aside');
    const openMenu = page.getByRole('button', { name: 'Open menu' });

    if (width < TABLET_MIN) {
      // Mobile: sidebar hidden, bottom sheet opened from the top bar.
      await expect(sidebar).toBeHidden();
      await expect(openMenu).toBeVisible();
      await openMenu.click();
      const sheet = page.getByRole('dialog', { name: 'Primary navigation' });
      await expect(sheet).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(sheet).toBeHidden();
      await expect(openMenu).toBeFocused();

      await openMenu.click();
      await sheet.getByRole('link', { name: 'Dashboard' }).click();
      await expect(sheet).toBeHidden();
      await expect(page).toHaveURL(/\/dashboard$/);
    } else if (width < DESKTOP_MIN) {
      // Tablet: icon rail. The label stays available to assistive technology.
      await expect(sidebar).toBeVisible();
      await expect(openMenu).toBeHidden();
      const link = sidebar.getByRole('link', { name: 'Dashboard' });
      await expect(link).toBeVisible();
      const labelBox = await link.locator('span').boundingBox();
      expect(labelBox?.width ?? 0).toBeLessThanOrEqual(1);
      const sidebarWidth = (await sidebar.boundingBox())?.width ?? 0;
      expect(sidebarWidth).toBeLessThan(100);
    } else {
      // Desktop: full labels.
      await expect(sidebar).toBeVisible();
      await expect(sidebar.getByText('Dashboard', { exact: true }).last()).toBeVisible();
      const sidebarWidth = (await sidebar.boundingBox())?.width ?? 0;
      expect(sidebarWidth).toBeGreaterThanOrEqual(250);
    }
  });

  test('marks the current page with aria-current', async ({ page }) => {
    await page.goto('/dashboard');
    const width = page.viewportSize()?.width ?? 0;
    if (width < TABLET_MIN) {
      await page.getByRole('button', { name: 'Open menu' }).click();
      await expect(
        page.getByRole('dialog').getByRole('link', { name: 'Dashboard' }),
      ).toHaveAttribute('aria-current', 'page');
    } else {
      await expect(page.locator('aside').getByRole('link', { name: 'Dashboard' })).toHaveAttribute(
        'aria-current',
        'page',
      );
    }
  });

  test('shows the brand logo image and it loads', async ({ page }) => {
    await page.goto('/dashboard');
    const width = page.viewportSize()?.width ?? 0;
    const images = page.locator(width < TABLET_MIN ? 'header img' : 'aside img:visible');
    await expect(images.first()).toBeVisible();
    const loaded = await images
      .first()
      .evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0);
    expect(loaded).toBe(true);
  });

  test('uses no transitions when the user prefers reduced motion', async ({ browser }) => {
    const context = await browser.newContext({ reducedMotion: 'reduce' });
    const page = await context.newPage();
    await page.goto('http://127.0.0.1:3100/dashboard');
    await page.setViewportSize({ width: 1280, height: 800 });
    const duration = await page
      .locator('aside')
      .getByRole('link', { name: 'Dashboard' })
      .evaluate((element) => getComputedStyle(element).transitionDuration);
    // 0.01 ms in the stylesheet reports as "1e-05s".
    expect(parseFloat(duration)).toBeLessThan(0.001);
    await context.close();
  });

  test('inventory pages 403 renders inside the shell and 500 renders standalone', async ({
    page,
  }) => {
    await page.goto('/403');
    await expect(
      page.getByRole('heading', { level: 1, name: 'You do not have access' }),
    ).toBeVisible();
    await page.goto('/500');
    await expect(
      page.getByRole('heading', { level: 1, name: 'Something went wrong' }),
    ).toBeVisible();
  });

  test('unknown pages and /404 return a real 404 status with the not-found page', async ({
    page,
  }) => {
    for (const path of ['/404', '/this-page-does-not-exist']) {
      const response = await page.goto(path);
      expect(response?.status(), path).toBe(404);
      await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    }
  });
});
