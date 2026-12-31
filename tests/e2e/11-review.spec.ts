import { test, expect } from '@playwright/test';
import {
  addMeasurement,
  addTask,
  clickNav,
  closeSphereOverlay,
  createGoalInPanel,
  ensureGoalDetails,
  expectHeading,
  expectNoFatalError,
  goalItem,
  markTaskDone,
  openApp,
  openSphereGoals,
  taskItem,
  todayKey,
} from './helpers';

test.describe('Итоги: квартальный обзор', () => {
  test('пустой профиль показывает «нет данных» без фиктивного общего процента', async ({ page }) => {
    await openApp(page, 'results');
    await expectNoFatalError(page);
    await expectHeading(page, 'Итоги');
    await expect(page.locator('main#main')).toContainText('нет данных');
    await expect(page.locator('main#main')).not.toContainText(/успешност[ьи] жизни/i);
    await expect(page.locator('main#main')).not.toContainText(/NaN|Infinity/);
  });

  test('задачи и прогресс целей за текущий квартал', async ({ page }) => {
    const today = todayKey();
    await openApp(page);
    await expectNoFatalError(page);

    // цель с измерением 25 из 100 → 25%
    const panel = await openSphereGoals(page, 'Карьера и финансы');
    await createGoalInPanel(page, panel, {
      title: 'Квартальная цель итогов QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Квартал',
    });
    const goal = goalItem(page, 'Квартальная цель итогов QA');
    await ensureGoalDetails(goal);
    await addMeasurement(goal, 25, today, 'Измерение для итогов');
    await closeSphereOverlay(page);

    // две задачи в текущем квартале: одна done, одна planned → 50% среди активных
    await clickNav(page, 'Сегодня', 'today');
    await addTask(page, { title: 'Итоги: выполненная задача QA', date: today });
    await addTask(page, { title: 'Итоги: плановая задача QA', date: today });
    await markTaskDone(taskItem(page, 'Итоги: выполненная задача QA'));

    await clickNav(page, 'Итоги', 'results');
    await expectHeading(page, 'Итоги');
    const reviewTasks = page.getByTestId('review-tasks');
    await expect(reviewTasks).toBeVisible();
    await expect(reviewTasks).toContainText('50%');
    const reviewGoals = page.getByTestId('review-goals');
    await expect(reviewGoals).toBeVisible();
    await expect(reviewGoals.getByTestId('goal-item').filter({ hasText: 'Квартальная цель итогов QA' })).toContainText('25%');
    await expect(page.locator('main#main')).not.toContainText(/NaN|Infinity/);
  });
});

test('из цели планирует действие, записывает измерение и сохраняет обзор', async ({ page }) => {
  await openApp(page);
  const panel = await openSphereGoals(page, 'Карьера и финансы');
  await createGoalInPanel(page, panel, {
    title: 'Проверить накопления',
    metric: 'numeric',
    direction: 'increase',
    baseline: 0,
    target: 100,
    horizon: 'Квартал',
  });
  const goal = goalItem(page, 'Проверить накопления');
  await goal.getByRole('link', { name: 'Запланировать действие' }).click();
  await expectHeading(page, 'Сегодня');

  await addTask(page, { title: 'Перевести первую сумму' });
  const task = taskItem(page, 'Перевести первую сумму');
  await expect(task).toContainText('Цель: Проверить накопления');
  await markTaskDone(task);
  await task.getByText('Записать результат цели').click();
  const form = task.getByTestId('measurement-form');
  await form.getByLabel('Значение').fill('25');
  await form.getByRole('button', { name: 'Добавить измерение' }).click();
  await expect(task.getByTestId('measurement-row')).toBeVisible();
  await task.getByRole('link', { name: 'Открыть итоги' }).click();
  await expect(goalItem(page, 'Проверить накопления')).toContainText('25%');

  await page.getByLabel('Что продолжить или изменить?').fill('Сохранить темп');
  await page.getByRole('button', { name: 'Сохранить обзор' }).click();
  await page.locator('summary').filter({ hasText: 'Срез на' }).click();
  await expect(page.getByText('Сохранить темп', { exact: true })).toBeVisible();

  await page.reload();
  await page.locator('summary').filter({ hasText: 'Срез на' }).click();
  await expect(page.locator('details[open]')).toContainText('Проверить накопления · 25%');
  await expect(page.locator('details[open]')).toContainText('Перевести первую сумму');

  await clickNav(page, 'Галактика', 'galaxy');
  await openSphereGoals(page, 'Карьера и финансы');
  await goal.getByTestId('goal-edit').click();
  const editor = page.getByTestId('goal-form');
  await editor.getByText('Как рассчитан прогресс', { exact: true }).click();
  await expect(editor).toContainText('Старт: 0, цель: 100');
  await expect(editor).toContainText('Выполнение задач учитывается отдельно.');
  await editor.getByRole('button', { name: 'Отметить цель достигнутой' }).click();
  await expect(editor.getByRole('button', { name: 'Подтвердить достижение' })).toBeDisabled();
  await editor.getByRole('button', { name: 'Отмена подтверждения' }).click();
  await expect(editor.getByTestId('goal-form-progress')).toContainText('25%');

  await editor.getByRole('button', { name: 'Отметить цель достигнутой' }).click();
  await editor.getByLabel('Почему цель достигнута при таком прогрессе?').fill('Итог подтверждён выпиской.');
  await editor.getByRole('button', { name: 'Подтвердить достижение' }).click();
  await expect(editor).toBeHidden();
  await expect(goal.getByText('Достигнута', { exact: true })).toBeVisible();
  await goal.getByText('Последнее подтверждение достижения').click();
  await expect(goal.getByText('Итог подтверждён выпиской.', { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});
