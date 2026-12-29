import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  addNote,
  addTask,
  clickNav,
  clickSettings,
  confirmDelete,
  createSphere,
  ensureSphereListVisible,
  expectHeading,
  expectNoFatalError,
  markTaskDone,
  noteItem,
  openApp,
  readStore,
  sphereListItem,
  taskItem,
  visibleDialog,
  waitForAppReady,
} from './helpers';

test.describe('Веб-портал: синхронизация вкладок одного браузера (BroadcastChannel)', () => {
  test('изменения в одной вкладке появляются во второй без перезагрузки', async ({ page, context }) => {
    await openApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Заметки', 'notes');
    await expectHeading(page, 'Заметки');

    const second = await context.newPage();
    await second.goto('/#/notes');
    await waitForAppReady(second);
    await expectNoFatalError(second);
    await expectHeading(second, 'Заметки');

    // маркеры окна доказывают, что вкладки не перезагружались
    await page.evaluate(() => {
      (window as unknown as { __qaTabMarker?: string }).__qaTabMarker = 'A';
    });
    await second.evaluate(() => {
      (window as unknown as { __qaTabMarker?: string }).__qaTabMarker = 'B';
    });

    // заметка: создать в A → появляется в B
    await addNote(page, { title: 'Синхронизация вкладок QA', body: 'Текст синхронизации' });
    await expect(noteItem(page, 'Синхронизация вкладок QA')).toBeVisible();
    await expect(noteItem(second, 'Синхронизация вкладок QA')).toBeVisible();
    expect(
      await second.evaluate(() => (window as unknown as { __qaTabMarker?: string }).__qaTabMarker),
      'tab B was not reloaded',
    ).toBe('B');

    // задачи: создать в A → видно в B; отметить done в B → обновляется в A
    await clickNav(page, 'Сегодня', 'today');
    await clickNav(second, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-12-15');
    await second.getByTestId('today-date').fill('2026-12-15');
    await addTask(page, { title: 'Задача синхронизации QA', date: '2026-12-15' });
    await expect(taskItem(page, 'Задача синхронизации QA')).toBeVisible();
    await expect(taskItem(second, 'Задача синхронизации QA')).toBeVisible();

    await markTaskDone(taskItem(second, 'Задача синхронизации QA'));
    await expect(taskItem(second, 'Задача синхронизации QA')).toHaveAttribute('data-status', 'done');
    await expect(taskItem(page, 'Задача синхронизации QA')).toHaveAttribute('data-status', 'done');
    expect(
      await page.evaluate(() => (window as unknown as { __qaTabMarker?: string }).__qaTabMarker),
      'tab A was not reloaded',
    ).toBe('A');

    // задачи: удалить в A → исчезает в B
    await taskItem(page, 'Задача синхронизации QA').getByTestId('task-delete').click();
    await confirmDelete(page);
    await expect(taskItem(page, 'Задача синхронизации QA')).toHaveCount(0);
    await expect(taskItem(second, 'Задача синхронизации QA')).toHaveCount(0);

    // сферы: создать в A → видно в B; удалить (каскад) в A → исчезает в B
    await clickNav(page, 'Галактика', 'galaxy');
    await clickNav(second, 'Галактика', 'galaxy');
    await ensureSphereListVisible(page);
    await ensureSphereListVisible(second);
    await createSphere(page, 'Синхронная сфера QA', 'Проверка BroadcastChannel');
    await expect(sphereListItem(page, 'Синхронная сфера QA').first()).toBeVisible();
    await expect(sphereListItem(second, 'Синхронная сфера QA').first()).toBeVisible();

    await sphereListItem(page, 'Синхронная сфера QA').first().click();
    await expect(page.getByTestId('sphere-back')).toBeVisible();
    await page.getByTestId('sphere-panel-open').click();
    const overlay = page.getByTestId('sphere-overlay');
    await expect(overlay).toBeVisible();
    const panel = overlay.getByTestId('sphere-panel');
    await panel.getByRole('button', { name: 'Удалить', exact: true }).click();
    const dialog = visibleDialog(page);
    await expect(dialog).toBeVisible();
    await confirmDelete(page);
    await expect(overlay).toHaveCount(0);
    await expect(sphereListItem(page, 'Синхронная сфера QA')).toHaveCount(0);
    await expect(sphereListItem(second, 'Синхронная сфера QA')).toHaveCount(0);

    // заметка: удалить в B → исчезает в A
    await clickNav(page, 'Заметки', 'notes');
    await clickNav(second, 'Заметки', 'notes');
    await noteItem(second, 'Синхронизация вкладок QA').getByTestId('note-delete').click();
    await confirmDelete(second);
    await expect(noteItem(second, 'Синхронизация вкладок QA')).toHaveCount(0);
    await expect(noteItem(page, 'Синхронизация вкладок QA')).toHaveCount(0);

    expect(
      await page.evaluate(() => (window as unknown as { __qaTabMarker?: string }).__qaTabMarker),
      'tab A still not reloaded',
    ).toBe('A');
    expect(
      await second.evaluate(() => (window as unknown as { __qaTabMarker?: string }).__qaTabMarker),
      'tab B still not reloaded',
    ).toBe('B');

    await second.close();
  });

  test('импорт бэкапа в одной вкладке обновляет вторую вкладку', async ({ page, context }) => {
    await openApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, { title: 'Исходная заметка синхронизации QA', body: 'До импорта' });
    await expect(noteItem(page, 'Исходная заметка синхронизации QA')).toBeVisible();

    const second = await context.newPage();
    await second.goto('/#/notes');
    await waitForAppReady(second);
    await expect(noteItem(second, 'Исходная заметка синхронизации QA')).toBeVisible();
    await second.evaluate(() => {
      (window as unknown as { __qaTabMarker?: string }).__qaTabMarker = 'B';
    });

    // экспорт из вкладки A
    await clickSettings(page);
    const downloadPromise = page.waitForEvent('download');
    await page.getByTestId('backup-export').click();
    const download = await downloadPromise;
    const filePath = await download.path();
    expect(filePath).toBeTruthy();
    const backup = JSON.parse(readFileSync(filePath!, 'utf8')) as {
      data: { notes: Array<Record<string, unknown>> };
    };
    const note = backup.data.notes.find((row) => row.title === 'Исходная заметка синхронизации QA');
    expect(note, 'note present in exported backup').toBeTruthy();
    note!.title = 'Импортированная заметка синхронизации QA';

    // импорт в A с подтверждением
    await page.getByTestId('backup-import-input').setInputFiles({
      name: 'tab-sync-backup.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(backup), 'utf8'),
    });
    const confirm = page.getByTestId('backup-import-confirm');
    await expect(confirm).toBeVisible();
    await confirm.click();
    await expect(confirm).toBeHidden();
    await expect
      .poll(
        async () =>
          (await readStore(page, 'notes')).filter(
            (row) => row.title === 'Импортированная заметка синхронизации QA',
          ).length,
        { timeout: 10_000 },
      )
      .toBe(1);

    // вкладка B (на «Заметках») обновляется без перезагрузки
    await expect(noteItem(second, 'Импортированная заметка синхронизации QA')).toBeVisible();
    await expect(noteItem(second, 'Исходная заметка синхронизации QA')).toHaveCount(0);
    expect(
      await second.evaluate(() => (window as unknown as { __qaTabMarker?: string }).__qaTabMarker),
      'tab B was not reloaded after import',
    ).toBe('B');

    await second.close();
  });
});
