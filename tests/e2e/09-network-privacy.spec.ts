import { test, expect } from '@playwright/test';
import {
  addNote,
  addTask,
  assertLocalNetworkOnly,
  clickNav,
  clickSettings,
  createSphere,
  ensureSphereListVisible,
  expectNoFatalError,
  monitorNetwork,
  openApp,
} from './helpers';

test.describe('AC9: сеть и приватность во время основных сценариев', () => {
  test('только same-origin запросы; пользовательские данные не уходят в сеть', async ({ page }) => {
    const network = monitorNetwork(page);
    const markers = ['Приватная сфера QA', 'Приватная задача QA', 'Приватная заметка QA', 'QA_SECRET_MARKER_9f3a'];

    await openApp(page);
    await expectNoFatalError(page);

    await ensureSphereListVisible(page);
    await createSphere(page, markers[0]);
    await expect(page.getByTestId('sphere-list-item').filter({ hasText: markers[0] }).first()).toBeVisible();

    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-12-21');
    await addTask(page, { title: markers[1], date: '2026-12-21', description: markers[3] });
    await expect(page.locator('[data-testid="task-item"]:visible').filter({ hasText: markers[1] })).toBeVisible();

    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, { title: markers[2], body: `Синтетический текст ${markers[3]}` });
    await expect(page.locator('[data-testid="note-item"]:visible').filter({ hasText: markers[2] })).toBeVisible();

    await clickNav(page, 'Итоги', 'results');
    await clickSettings(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('backup-export').click();
    const download = await downloadPromise;
    expect(await download.path()).toBeTruthy();

    // все маршруты
    for (const item of [
      { label: 'Галактика', route: 'galaxy' },
      { label: 'Сегодня', route: 'today' },
      { label: 'Итоги', route: 'results' },
      { label: 'Заметки', route: 'notes' },
    ] as const) {
      await clickNav(page, item.label, item.route);
    }

    assertLocalNetworkOnly(network, { forbiddenMarkers: markers });

    // performance resource entries тоже только same-origin
    const externalOrigins = await page.evaluate(() => {
      const origin = window.location.origin;
      const origins = new Set<string>();
      for (const entry of performance.getEntriesByType('resource')) {
        try {
          const parsed = new URL((entry as PerformanceResourceTiming).name);
          if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
            if (parsed.origin !== origin) origins.add(parsed.origin);
          }
        } catch {
          // ignore non-URL entries
        }
      }
      return Array.from(origins);
    });
    expect(externalOrigins, 'no third-party resource origins').toEqual([]);

    // никаких отправок данных: только GET-запросы к same-origin
    const writes = network.filter((entry) => entry.method !== 'GET' && !entry.url.startsWith('blob:'));
    expect(writes, 'no non-GET requests during app flows').toEqual([]);
    expect(network.length, 'requests observed').toBeGreaterThan(0);
  });
});
