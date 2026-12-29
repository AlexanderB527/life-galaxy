import { test, expect } from '@playwright/test';
import {
  addNote,
  byLabel,
  clickNav,
  closeSphereOverlay,
  confirmDelete,
  createGoalInPanel,
  expectNoFatalError,
  noteItem,
  openApp,
  openSphereGoals,
  readStore,
  reloadApp,
  screenshot,
  visibleDialog,
} from './helpers';

test.describe('AC5: заметки — CRUD, поиск, привязка, HTML как текст', () => {
  test('создать/отредактировать/найти/привязать к цели, reload, HTML как текст, удалить', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);

    // синтетическая цель для привязки заметки
    const panel = await openSphereGoals(page, 'Отдых');
    await createGoalInPanel(page, panel, {
      title: 'Цель для заметки QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });

    await closeSphereOverlay(page);
    await clickNav(page, 'Заметки', 'notes');
    await addNote(page, {
      title: 'Синтетическая заметка QA',
      body: 'Синтетический текст для поиска',
      goal: 'Цель для заметки QA',
    });
    const note = noteItem(page, 'Синтетическая заметка QA');
    await expect(note).toBeVisible();
    await expect(note).toContainText('Синтетический текст для поиска');
    await expect(note).toContainText('Цель для заметки QA');
    await screenshot(page, testInfo, 'notes-created');

    // редактирование
    await note.getByTestId('note-edit').click();
    const dialogMaybe = visibleDialog(page);
    const form = (await dialogMaybe.count()) > 0 && (await dialogMaybe.isVisible().catch(() => false))
      ? dialogMaybe
      : page.getByTestId('note-form');
    await byLabel(form, 'Заголовок').fill('Обновлённая заметка QA');
    await byLabel(form, 'Текст').fill('Обновлённый текст QA');
    await form.getByRole('button', { name: /^(Сохранить|Сохранить заметку)$/ }).first().click();
    await expect(noteItem(page, 'Обновлённая заметка QA')).toBeVisible();
    await expect(noteItem(page, 'Синтетическая заметка QA')).toHaveCount(0);

    // вторая заметка для поиска
    await addNote(page, { title: 'Вторая заметка QA', body: 'Другой синтетический текст' });
    await expect(noteItem(page, 'Вторая заметка QA')).toBeVisible();

    const search = page.getByTestId('notes-search');
    await search.fill('обновлённая');
    await expect(noteItem(page, 'Обновлённая заметка QA')).toBeVisible();
    await expect(noteItem(page, 'Вторая заметка QA')).toHaveCount(0);
    await search.fill('ВТОРАЯ');
    await expect(noteItem(page, 'Вторая заметка QA')).toBeVisible();
    await expect(noteItem(page, 'Обновлённая заметка QA')).toHaveCount(0);
    await search.fill('');
    await expect(page.locator('[data-testid="note-item"]:visible')).toHaveCount(2);

    // reload: данные и привязка к цели сохранены
    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(noteItem(page, 'Обновлённая заметка QA')).toContainText('Цель для заметки QA');
    await expect(noteItem(page, 'Вторая заметка QA')).toBeVisible();

    const notesRows = await readStore(page, 'notes');
    const goalsRows = await readStore(page, 'goals');
    const updated = notesRows.find((row) => row.title === 'Обновлённая заметка QA');
    expect(updated, 'updated note stored in IndexedDB').toBeTruthy();
    const linkedGoal = goalsRows.find((row) => row.title === 'Цель для заметки QA');
    expect(updated!.goalId).toBe(linkedGoal!.id);

    // HTML в заголовке/тексте выводится как текст, не исполняется
    const htmlPayload = '<img src=x onerror="window.__xss=1"> <script>window.__xss=2</script>';
    await addNote(page, { title: 'HTML заметка QA', body: htmlPayload });
    const htmlNote = noteItem(page, 'HTML заметка QA');
    await expect(htmlNote).toBeVisible();
    await expect(htmlNote).toContainText('<img src=x onerror="window.__xss=1">');
    await expect(htmlNote).toContainText('<script>window.__xss=2</script>');
    await expect(page.locator('[data-testid="note-item"] img[src="x"]')).toHaveCount(0);
    await expect(page.locator('[data-testid="note-item"] script')).toHaveCount(0);
    const xss = await page.evaluate(() => (window as unknown as { __xss?: unknown }).__xss);
    expect(xss, 'HTML payload must not execute').toBeUndefined();

    // удаление с подтверждением
    await htmlNote.getByTestId('note-delete').click();
    await confirmDelete(page);
    await expect(noteItem(page, 'HTML заметка QA')).toHaveCount(0);
    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(noteItem(page, 'HTML заметка QA')).toHaveCount(0);
    await expect(page.locator('[data-testid="note-item"]:visible')).toHaveCount(2);
  });
});
