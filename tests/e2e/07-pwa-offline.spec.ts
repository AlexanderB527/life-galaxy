import { test, expect } from '@playwright/test';
import {
  addNote,
  addTask,
  clickNav,
  expectHeading,
  expectNoFatalError,
  noteItem,
  openApp,
  screenshot,
  taskItem,
  waitForAppReady,
} from './helpers';

test.describe('AC7: PWA service worker и offline-работа', () => {
  test('после онлайн-загрузки: offline reload, создание задачи/заметки, offline reload', async ({ page, context }, testInfo) => {
    test.setTimeout(60_000);
    await openApp(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Галактика');

    // ждём активации service worker и контроля над страницей
    const swActive = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) return false;
      const registration = await Promise.race([
        navigator.serviceWorker.ready,
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 10_000)),
      ]);
      return !!registration?.active;
    });
    expect(swActive, 'service worker active').toBe(true);
    await page.reload();
    await waitForAppReady(page);
    await expect
      .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 10_000 })
      .toBe(true);

    // уходим в offline и перезагружаем: app shell должен подняться из кэша
    await context.setOffline(true);
    try {
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForAppReady(page);
      await expectNoFatalError(page);
      await expectHeading(page, 'Галактика');

      // создаём задачу без сети
      await clickNav(page, 'Сегодня', 'today');
      await expectHeading(page, 'Сегодня');
      await page.getByTestId('today-date').fill('2026-12-20');
      await addTask(page, { title: 'Офлайн задача QA', date: '2026-12-20' });
      await expect(taskItem(page, 'Офлайн задача QA')).toBeVisible();

      // создаём заметку без сети
      await clickNav(page, 'Заметки', 'notes');
      await expectHeading(page, 'Заметки');
      await addNote(page, { title: 'Офлайн заметка QA', body: 'Создано без сети' });
      await expect(noteItem(page, 'Офлайн заметка QA')).toBeVisible();
      await screenshot(page, testInfo, 'offline-notes');

      // offline reload: заметка на месте, задача тоже
      await page.reload({ waitUntil: 'domcontentloaded' });
      await waitForAppReady(page);
      await expectNoFatalError(page);
      await expectHeading(page, 'Заметки');
      await expect(noteItem(page, 'Офлайн заметка QA')).toBeVisible();

      await clickNav(page, 'Сегодня', 'today');
      await page.getByTestId('today-date').fill('2026-12-20');
      await expect(taskItem(page, 'Офлайн задача QA')).toBeVisible();
    } finally {
      await context.setOffline(false);
    }
  });
});
