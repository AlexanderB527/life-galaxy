import { test, expect } from '@playwright/test';
import {
  MAIN_NAV,
  ROUTE_HEADINGS,
  clickNav,
  clickSettings,
  closeSphereOverlay,
  expectHeading,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  openApp,
  openSphere,
  screenshot,
  visibleDialog,
  constellation,
  wheelRoot,
  type RouteName,
} from './helpers';

test.describe('AC8: desktop+mobile навигация, overflow, клавиатура, reduced-motion, 44px', () => {
  test('навигация по всем вкладкам + настройки, CTA видимы, скриншоты', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Галактика');
    await expect(page.getByRole('button', { name: 'Создать сферу' }).first()).toBeVisible();
    await screenshot(page, testInfo, 'a11y-galaxy');

    for (const item of MAIN_NAV.slice(1)) {
      await clickNav(page, item.label, item.route);
      await expectHeading(page, ROUTE_HEADINGS[item.route]);
      if (item.route === 'today') {
        await expect(page.getByTestId('task-form').getByRole('button', { name: /Добавить задачу/ })).toBeVisible();
      }
      if (item.route === 'notes') {
        await expect(page.getByTestId('note-form').getByRole('button', { name: /Сохранить|Добавить/ }).first()).toBeVisible();
      }
      await screenshot(page, testInfo, `a11y-${item.route}`);
    }

    await clickSettings(page);
    await expectHeading(page, 'Настройки');
    await expect(page.getByTestId('backup-export')).toBeVisible();
    await screenshot(page, testInfo, 'a11y-settings');

    // browser back возвращает на предыдущий маршрут
    await page.goBack();
    await expectHeading(page, 'Заметки');
  });

  test('нет горизонтального overflow на всех маршрутах и в панели сферы', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    for (const route of Object.keys(ROUTE_HEADINGS) as RouteName[]) {
      await page.goto(`/#/${route}`);
      await expectHeading(page, ROUTE_HEADINGS[route]);
      await expectNoHorizontalOverflow(page, route);
    }
    await page.goto('/#/galaxy');
    await expectHeading(page, 'Галактика');
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.locator('main aside')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'spiral galaxy');
    // спираль + зум созвездия на всю ширину (без постоянной панели/сайдбара)
    await constellation(page, 'Здоровье').click();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.getByTestId('constellation-empty-hint')).toBeVisible();
    await expect(page.getByTestId('sphere-panel-open')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'zoomed constellation full width');
    // оверлей «О сфере» поверх созвездия
    await page.getByTestId('sphere-panel-open').click();
    await expect(page.getByTestId('sphere-overlay')).toBeVisible();
    await expect(page.getByTestId('sphere-panel')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'sphere overlay over constellation');
    await closeSphereOverlay(page);
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    // список (отдельный вид) + оверлей панели сферы
    const panel = await openSphere(page, 'Карьера и финансы');
    await expect(panel).toBeVisible();
    await expectNoHorizontalOverflow(page, 'sphere overlay in list view');
    await closeSphereOverlay(page);
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('sphere-back')).toHaveCount(0);
  });

  test('ключевые кликабельные зоны не меньше 44 CSS px', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    // No Playwright-only pseudo-classes (:visible) here: these selectors run in the browser DOM.
    const ctaSelectors = [
      'nav[aria-label="Основная навигация"] a',
      'a[aria-label="Настройки"]',
      'main button',
      'main [role="tab"]',
      'main a.lg-btn',
      'main input[type="submit"]',
      '[data-testid="constellation"]',
    ];
    for (const route of Object.keys(ROUTE_HEADINGS) as RouteName[]) {
      await page.goto(`/#/${route}`);
      await expectHeading(page, ROUTE_HEADINGS[route]);
      const violations = await page.evaluate((selectors) => {
        const seen = new Set<Element>();
        const result: Array<{ text: string; width: number; height: number; where: string }> = [];
        const isVisible = (el: Element): boolean => {
          // Display:none ancestors (e.g. desktop nav on mobile, bottom nav on desktop) yield no client rects.
          if (el.getClientRects().length === 0) return false;
          const style = getComputedStyle(el);
          if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
          const rect = el.getBoundingClientRect();
          return rect.width > 0 || rect.height > 0;
        };
        for (const selector of selectors) {
          for (const el of Array.from(document.querySelectorAll(selector))) {
            if (seen.has(el)) continue;
            seen.add(el);
            if (!isVisible(el)) continue;
            const rect = el.getBoundingClientRect();
            if (rect.height < 43.5 || (el.matches('a[aria-label="Настройки"], .lg-icon-btn') && rect.width < 43.5)) {
              result.push({
                text: (el.textContent ?? el.getAttribute('aria-label') ?? '').trim().slice(0, 40),
                width: Math.round(rect.width * 10) / 10,
                height: Math.round(rect.height * 10) / 10,
                where: `${selector} @ ${window.location.hash}`,
              });
            }
          }
        }
        return result;
      }, ctaSelectors);
      expect(violations, `touch targets < 44px on ${route}`).toEqual([]);
    }
  });

  test('клавиатура: Tab/Enter/Escape, skip-link не меняет маршрут, видимый focus', async ({ page }, testInfo) => {
    await openApp(page, 'today');
    await expectNoFatalError(page);
    await expectHeading(page, 'Сегодня');

    // skip-link — первый Tab; Enter переводит фокус в main и НЕ меняет маршрут
    await page.keyboard.press('Tab');
    const skipFocused = await page.evaluate(() => document.activeElement?.classList.contains('skip-link'));
    expect(skipFocused, 'skip link is first tab stop').toBe(true);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/#\/today$/);
    await expectHeading(page, 'Сегодня');
    const mainFocused = await page.evaluate(() => document.activeElement?.id === 'main');
    expect(mainFocused, 'skip link moves focus to main').toBe(true);

    // Enter на навигационной ссылке (desktop: Tab до ссылки; mobile: фокус + Enter)
    if (testInfo.project.name === 'desktop-chrome') {
      // после skip-link фокус в main; возвращаемся к навигации через Tab-цикл
      await page.locator('body').click({ position: { x: 5, y: 5 } });
      let focusedNotes = false;
      for (let index = 0; index < 25; index += 1) {
        await page.keyboard.press('Tab');
        const text = await page.evaluate(() => (document.activeElement?.textContent ?? '').trim());
        if (text === 'Заметки') {
          focusedNotes = true;
          break;
        }
      }
      expect(focusedNotes, 'Tab reaches nav link "Заметки"').toBe(true);
      const outline = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el) return null;
        const cs = getComputedStyle(el);
        return { style: cs.outlineStyle, width: cs.outlineWidth };
      });
      expect(outline, 'focus-visible outline').not.toBeNull();
      expect(outline!.style).not.toBe('none');
      expect(parseFloat(outline!.width)).toBeGreaterThan(0);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#\/notes$/);
      await expectHeading(page, 'Заметки');
    } else {
      const notesLink = page
        .locator('nav[aria-label="Основная навигация"]:visible')
        .getByRole('link', { name: 'Заметки', exact: true });
      await notesLink.focus();
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/#\/notes$/);
      await expectHeading(page, 'Заметки');
    }

    // Escape закрывает диалог
    await page.goto('/#/galaxy');
    await expectHeading(page, 'Галактика');
    const panel = await openSphere(page, 'Карьера и финансы');
    const goalsTab = panel.getByRole('tab', { name: 'Цели', exact: true });
    if ((await goalsTab.count()) > 0) await goalsTab.click();
    await panel.getByRole('button', { name: /Создать цель|Добавить цель/ }).first().click();
    const goalForm = page.getByTestId('goal-form');
    await expect(goalForm).toBeVisible();
    await expect(visibleDialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(goalForm).toBeHidden();
    // оверлей сферы остался открытым; второй Escape закрывает его
    await expect(page.getByTestId('sphere-overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('sphere-overlay')).toBeHidden();
  });

  test('reduced-motion: анимации отключены, элементы доступны', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);
    await expectNoFatalError(page);
    const matches = await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches);
    expect(matches).toBe(true);

    const panel = await openSphere(page, 'Карьера и финансы');
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('tab', { name: 'Цели', exact: true })).toBeVisible();

    const maxDurationMs = await page.evaluate(() => {
      const toMs = (value: string) =>
        value
          .split(',')
          .map((part) => {
            const trimmed = part.trim();
            if (trimmed.endsWith('ms')) return parseFloat(trimmed);
            if (trimmed.endsWith('s')) return parseFloat(trimmed) * 1000;
            return 0;
          })
          .filter((n) => !Number.isNaN(n));
      let max = 0;
      for (const el of Array.from(document.querySelectorAll('*'))) {
        const cs = getComputedStyle(el);
        for (const duration of [...toMs(cs.transitionDuration), ...toMs(cs.animationDuration)]) {
          if (duration > max) max = duration;
        }
      }
      return max;
    });
    expect(maxDurationMs, 'max transition/animation duration under reduced motion, ms').toBeLessThanOrEqual(10);

    await page.goto('/#/today');
    await expectHeading(page, 'Сегодня');
    await expectNoHorizontalOverflow(page, 'today reduced motion');
  });
});
