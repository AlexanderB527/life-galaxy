import { test, expect } from '@playwright/test';
import {
  BASE_URL,
  MAIN_NAV,
  ROUTE_HEADINGS,
  clickNav,
  clickSettings,
  expectHeading,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  openApp,
  screenshot,
  waitForAppReady,
  type RouteName,
} from './helpers';

test.describe('smoke: production shell', () => {
  test('smoke: shell renders header, visible navigation and settings link', async ({ page }, testInfo) => {
    await page.goto('/');
    await expect(page.locator('.app-header')).toBeVisible();
    await expect(page.getByRole('link', { name: /Life Galaxy/ })).toBeVisible();
    const nav = page.locator('nav[aria-label="Основная навигация"]:visible');
    await expect(nav).toBeVisible();
    for (const item of MAIN_NAV) {
      await expect(nav.getByRole('link', { name: item.label, exact: true })).toBeVisible();
    }
    await expect(page.locator('a[aria-label="Настройки"]:visible')).toBeVisible();

    if (testInfo.project.name === 'desktop-chrome') {
      await expect(page.locator('.desktop-nav')).toBeVisible();
      await expect(page.locator('.bottom-nav')).toBeHidden();
    } else {
      await expect(page.locator('.bottom-nav')).toBeVisible();
      await expect(page.locator('.desktop-nav')).toBeHidden();
    }

    await screenshot(page, testInfo, 'smoke-galaxy');
    await expectNoHorizontalOverflow(page, 'galaxy shell');
  });

  test('smoke: main navigation switches routes and marks active link', async ({ page }) => {
    await page.goto('/');
    for (const item of MAIN_NAV) {
      const link = page
        .locator('nav[aria-label="Основная навигация"]:visible')
        .getByRole('link', { name: item.label, exact: true });
      await link.click();
      await expect(page).toHaveURL(new RegExp(`#/${item.route}$`));
      await expect(link).toHaveAttribute('aria-current', 'page');
    }
    await clickSettings(page);
    await expect(page.locator('a[aria-label="Настройки"]:visible')).toHaveAttribute('aria-current', 'page');
    await clickNav(page, 'Галактика', 'galaxy');
    await expect(page).toHaveURL(/#\/galaxy$/);
  });

  test('smoke: no horizontal overflow on shell routes', async ({ page }) => {
    for (const route of Object.keys(ROUTE_HEADINGS) as RouteName[]) {
      await page.goto(`/#/${route}`);
      await waitForAppReady(page);
      await expectNoHorizontalOverflow(page, `${route} shell`);
    }
  });

  test('smoke: PWA manifest, icons and service worker are available', async ({ page }) => {
    await page.goto('/');
    const manifestHref = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(manifestHref, 'manifest link present').toBeTruthy();
    const manifestUrl = new URL(manifestHref!, BASE_URL).toString();
    const manifestRes = await page.request.get(manifestUrl);
    expect(manifestRes.status(), 'manifest HTTP status').toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.name).toBe('Life Galaxy');
    expect(manifest.display).toBe('standalone');
    const icons: Array<{ src: string; sizes?: string; type?: string }> = manifest.icons ?? [];
    const sizes = icons.map((icon) => icon.sizes);
    expect(sizes).toEqual(expect.arrayContaining(['192x192', '512x512']));
    for (const icon of icons) {
      const iconRes = await page.request.get(new URL(icon.src, BASE_URL).toString());
      expect(iconRes.status(), `icon ${icon.src}`).toBe(200);
      expect(iconRes.headers()['content-type'], `icon ${icon.src}`).toContain('image/png');
    }
    const faviconRes = await page.request.get(new URL('/icon.svg', BASE_URL).toString());
    expect(faviconRes.status(), 'favicon /icon.svg').toBe(200);

    const sw = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return null;
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
      ]);
      if (!registration) return null;
      return { scriptURL: registration.active?.scriptURL ?? '', scope: registration.scope };
    });
    expect(sw, 'service worker registered').not.toBeNull();
    expect(sw!.scriptURL).toMatch(/\/sw\.js$/);

    await page.reload();
    await waitForAppReady(page);
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 10_000 })
      .toBe(true);
    const cacheKeys = await page.evaluate(() => caches.keys());
    expect(cacheKeys.length, 'precache populated').toBeGreaterThan(0);
  });

  // This test documents the current scaffold gap: until core persistence + UI pages are merged,
  // the store fails and main shows the fatal error instead of page content.
  test('smoke: local store initializes and page content renders on every route', async ({ page }) => {
    for (const route of Object.keys(ROUTE_HEADINGS) as RouteName[]) {
      await openApp(page, route);
      await expectNoFatalError(page);
      await expectHeading(page, ROUTE_HEADINGS[route]);
    }
  });
});
