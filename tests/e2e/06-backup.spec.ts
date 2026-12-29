import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import {
  BASE_URL,
  addMeasurement,
  addNote,
  addTask,
  byLabel,
  clickNav,
  clickSettings,
  closeSphereOverlay,
  createGoalInPanel,
  createSphere,
  ensureGoalDetails,
  ensureSphereListVisible,
  expectNoFatalError,
  habitMark,
  noteItem,
  openApp,
  openSphereGoals,
  readStore,
  reloadApp,
  setHabitMode,
  sphereListItem,
  taskItem,
  visibleDialog,
} from './helpers';

interface BackupEnvelope {
  format: string;
  schemaVersion: number;
  exportedAt: string;
  data: Record<string, Array<Record<string, unknown>>>;
}

async function exportBackup(page: Page): Promise<{ backup: BackupEnvelope; json: string }> {
  const downloadPromise = page.waitForEvent('download');
  await page.getByTestId('backup-export').click();
  const download = await downloadPromise;
  const filePath = await download.path();
  expect(filePath, 'download path').toBeTruthy();
  const json = readFileSync(filePath!, 'utf8');
  return { backup: JSON.parse(json) as BackupEnvelope, json };
}

function uploadBackup(page: Page, filename: string, content: string): Promise<void> {
  return page.getByTestId('backup-import-input').setInputFiles({
    name: filename,
    mimeType: 'application/json',
    buffer: Buffer.from(content, 'utf8'),
  });
}

test.describe('AC6: экспорт/импорт бэкапа', () => {
  test('экспорт всех сущностей → импорт на чистом профиле → reload', async ({ page, browser }) => {
    await openApp(page);
    await expectNoFatalError(page);

    // заполняем профиль синтетическими данными всех типов
    await ensureSphereListVisible(page);
    await createSphere(page, 'Сфера бэкапа QA', 'Синтетическое описание');
    const panel = await openSphereGoals(page, 'Сфера бэкапа QA');
    await createGoalInPanel(page, panel, {
      title: 'Цель бэкапа QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      unit: 'ед.',
      horizon: 'Год',
    });
    const goal = page.getByTestId('goal-item').filter({ hasText: 'Цель бэкапа QA' });
    await ensureGoalDetails(goal);
    await addMeasurement(goal, 25, '2026-12-15', 'Измерение бэкапа QA');

    await closeSphereOverlay(page);
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-12-15');
    await addTask(page, { title: 'Задача бэкапа QA', date: '2026-12-15' });
    const habits = page.getByTestId('habits-section');
    await habits.getByRole('button', { name: 'Добавить привычку' }).first().click();
    const habitForm = page.getByTestId('habit-form');
    await expect(habitForm).toBeVisible();
    await byLabel(habitForm, 'Название').fill('Привычка бэкапа QA');
    await byLabel(habitForm, 'Описание').fill('Синтетическая привычка');
    await habitForm.getByRole('checkbox', { name: 'Минимальный', exact: true }).check();
    await habitForm.getByRole('checkbox', { name: 'Стандартный', exact: true }).check();
    await habitForm.getByRole('button', { name: /^(Сохранить|Добавить привычку)$/ }).first().click();
    await expect(habitForm).toBeHidden();
    await setHabitMode(page, 'Стандартный');
    await habitMark(page, 'Привычка бэкапа QA').check();

    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, {
      title: 'Заметка бэкапа QA',
      body: 'Текст бэкапа QA',
      goal: 'Цель бэкапа QA',
    });
    await expect(noteItem(page, 'Заметка бэкапа QA')).toBeVisible();

    await clickSettings(page);
    const { backup, json } = await exportBackup(page);
    expect(backup.format).toBe('life-galaxy-backup');
    expect(backup.schemaVersion).toBe(1);
    expect(typeof backup.exportedAt).toBe('string');
    expect(backup.data.spheres.map((row) => row.name)).toContain('Сфера бэкапа QA');
    expect(backup.data.goals.map((row) => row.title)).toContain('Цель бэкапа QA');
    expect(backup.data.measurements.map((row) => row.value)).toContain(25);
    expect(backup.data.tasks.map((row) => row.title)).toContain('Задача бэкапа QA');
    expect(backup.data.habits.map((row) => row.name)).toContain('Привычка бэкапа QA');
    expect(backup.data.habitDays.length).toBeGreaterThanOrEqual(1);
    expect(backup.data.notes.map((row) => row.title)).toContain('Заметка бэкапа QA');
    expect(backup.data.spheres.length).toBe(7);

    // чистый профиль в новом контексте
    const contextB = await browser.newContext({ baseURL: BASE_URL, viewport: { width: 1440, height: 900 } });
    try {
      const pageB = await contextB.newPage();
      await openApp(pageB);
      await expectNoFatalError(pageB);
      await ensureSphereListVisible(pageB);
      await expect(pageB.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(6);
      await expect(sphereListItem(pageB, 'Сфера бэкапа QA')).toHaveCount(0);
      const beforeImport = await readStore(pageB, 'spheres');
      expect(beforeImport.length).toBe(6);

      await clickSettings(pageB);
      await uploadBackup(pageB, 'life-galaxy-backup.json', json);
      const confirm = pageB.getByTestId('backup-import-confirm');
      await expect(confirm).toBeVisible();
      await confirm.click();
      await expect(confirm).toBeHidden();
      await expect
        .poll(async () => (await readStore(pageB, 'notes')).length, { timeout: 10_000 })
        .toBeGreaterThanOrEqual(1);

      // все сущности восстановлены
      await clickNav(pageB, 'Заметки', 'notes');
      await expect(noteItem(pageB, 'Заметка бэкапа QA')).toBeVisible();
      await expect(noteItem(pageB, 'Заметка бэкапа QA')).toContainText('Цель бэкапа QA');
      await clickNav(pageB, 'Галактика', 'galaxy');
      await ensureSphereListVisible(pageB);
      await expect(sphereListItem(pageB, 'Сфера бэкапа QA').first()).toBeVisible();
      const panelB = await openSphereGoals(pageB, 'Сфера бэкапа QA');
      await expect(panelB.getByTestId('goal-item').filter({ hasText: 'Цель бэкапа QA' })).toContainText('25%');
      await closeSphereOverlay(pageB);
      await clickNav(pageB, 'Сегодня', 'today');
      await pageB.getByTestId('today-date').fill('2026-12-15');
      await expect(taskItem(pageB, 'Задача бэкапа QA')).toBeVisible();
      await expect(habitMark(pageB, 'Привычка бэкапа QA')).toBeChecked();

      // reload: данные из IndexedDB на месте
      await reloadApp(pageB);
      await expectNoFatalError(pageB);
      await clickNav(pageB, 'Заметки', 'notes');
      await expect(noteItem(pageB, 'Заметка бэкапа QA')).toBeVisible();
      const stores = {
        spheres: await readStore(pageB, 'spheres'),
        goals: await readStore(pageB, 'goals'),
        measurements: await readStore(pageB, 'measurements'),
        tasks: await readStore(pageB, 'tasks'),
        habits: await readStore(pageB, 'habits'),
        habitDays: await readStore(pageB, 'habitDays'),
        notes: await readStore(pageB, 'notes'),
      };
      expect(stores.spheres.length).toBe(7);
      expect(stores.goals.map((row) => row.title)).toContain('Цель бэкапа QA');
      expect(stores.measurements.map((row) => row.value)).toContain(25);
      expect(stores.tasks.map((row) => row.title)).toContain('Задача бэкапа QA');
      expect(stores.habits.map((row) => row.name)).toContain('Привычка бэкапа QA');
      expect(stores.habitDays.length).toBeGreaterThanOrEqual(1);
      expect(stores.notes.map((row) => row.title)).toContain('Заметка бэкапа QA');
    } finally {
      await contextB.close();
    }
  });

  test('невалидный импорт и отмена подтверждения не меняют данные', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, { title: 'Существующая заметка QA', body: 'Данные должны сохраниться' });
    await expect(noteItem(page, 'Существующая заметка QA')).toBeVisible();
    const baselineNotes = await readStore(page, 'notes');
    expect(baselineNotes.length).toBe(1);

    await clickSettings(page);
    const errorSurface = page.locator(
      '[role="alert"]:visible, [data-testid="backup-status"]:visible, .lg-error:visible',
    );

    const invalidPayloads: Array<{ name: string; content: string }> = [
      { name: 'invalid-json.json', content: '{not valid json' },
      {
        name: 'schema-v2.json',
        content: JSON.stringify({
          format: 'life-galaxy-backup',
          schemaVersion: 2,
          exportedAt: new Date().toISOString(),
          data: { spheres: [], goals: [], measurements: [], tasks: [], habits: [], habitDays: [], notes: [] },
        }),
      },
      {
        name: 'missing-collection.json',
        content: JSON.stringify({
          format: 'life-galaxy-backup',
          schemaVersion: 1,
          exportedAt: new Date().toISOString(),
          data: { spheres: [], goals: [], measurements: [], tasks: [], habits: [], habitDays: [] },
        }),
      },
    ];

    for (const payload of invalidPayloads) {
      await uploadBackup(page, payload.name, payload.content);
      await expect(errorSurface.first(), `error shown for ${payload.name}`).toBeVisible();
      await expect(errorSurface.first()).not.toBeEmpty();
      await expect(
        page.getByTestId('backup-import-confirm'),
        `no confirmation for invalid ${payload.name}`,
      ).toBeHidden();
      const notes = await readStore(page, 'notes');
      expect(notes.length, `notes unchanged after ${payload.name}`).toBe(1);
      expect(notes[0].title).toBe('Существующая заметка QA');
      const spheres = await readStore(page, 'spheres');
      expect(spheres.length, `spheres unchanged after ${payload.name}`).toBe(6);
    }

    // отмена подтверждения валидного импорта
    const { backup } = await exportBackup(page);
    const renamed = JSON.parse(JSON.stringify(backup)) as BackupEnvelope;
    const targetNote = renamed.data.notes.find((row) => row.title === 'Существующая заметка QA');
    expect(targetNote, 'note in exported backup').toBeTruthy();
    targetNote!.title = 'Импорт отменён QA';

    await uploadBackup(page, 'valid-cancelled.json', JSON.stringify(renamed));
    const confirm = page.getByTestId('backup-import-confirm');
    await expect(confirm).toBeVisible();
    const dialog = visibleDialog(page);
    if ((await dialog.count()) > 0 && (await dialog.isVisible().catch(() => false))) {
      await dialog.getByRole('button', { name: 'Отмена', exact: true }).click();
    } else {
      await page.getByTestId('backup-import-cancel').click();
    }
    await expect(confirm).toBeHidden();
    const afterCancel = await readStore(page, 'notes');
    expect(afterCancel.length).toBe(1);
    expect(afterCancel[0].title).toBe('Существующая заметка QA');

    await reloadApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Заметки', 'notes');
    await expect(noteItem(page, 'Существующая заметка QA')).toBeVisible();

    // подтверждённый импорт того же валидного бэкапа применяется
    await clickSettings(page);
    await uploadBackup(page, 'valid-confirmed.json', JSON.stringify(renamed));
    await expect(confirm).toBeVisible();
    await confirm.click();
    await expect(confirm).toBeHidden();
    await expect
      .poll(async () => (await readStore(page, 'notes')).map((row) => row.title), { timeout: 10_000 })
      .toContain('Импорт отменён QA');
    await clickNav(page, 'Заметки', 'notes');
    await expect(noteItem(page, 'Импорт отменён QA')).toBeVisible();
    await expect(noteItem(page, 'Существующая заметка QA')).toHaveCount(0);
  });
});
