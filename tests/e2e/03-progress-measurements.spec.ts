import { test, expect } from '@playwright/test';
import {
  addMeasurement,
  addTask,
  clickNav,
  closeSphereOverlay,
  createGoalInPanel,
  editMeasurement,
  ensureGoalDetails,
  expectNoFatalError,
  goalItem,
  markTaskDone,
  openApp,
  openRoute,
  openSphereGoals,
  reloadApp,
  taskItem,
} from './helpers';

test.describe('AC3: прогресс по метрикам, измерения, история', () => {
  test('100→80 @90 = 50%; задача done не меняет прогресс; правка/история; перевыполнение', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    const panel = await openSphereGoals(page, 'Карьера и финансы');
    await createGoalInPanel(page, panel, {
      title: 'Снижение QA',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 80,
      unit: 'баллы',
      horizon: 'Год',
      startDate: '2026-01-01',
      targetDate: '2026-12-31',
    });

    const goal = goalItem(page, 'Снижение QA');
    await expect(goal).toBeVisible();
    await expect(goal.getByTestId('goal-progress')).toContainText('нет данных');
    await expect(goal).not.toContainText(/NaN|Infinity/);
    await expect(page.locator('main#main')).not.toContainText(/NaN|Infinity/);

    await ensureGoalDetails(goal);
    await addMeasurement(goal, 90, '2026-12-10', 'Первое измерение');
    await expect(goal.getByTestId('goal-progress')).toContainText('50%');
    const history = goal.getByTestId('measurement-history');
    await expect(history.getByTestId('measurement-row')).toHaveCount(1);
    await expect(history.getByTestId('measurement-row').first()).toContainText('90');
    await expect(history.getByTestId('measurement-row').first()).toContainText('баллы');
    await expect(history.getByTestId('measurement-row').first()).toContainText('Первое измерение');

    // выполненная задача, привязанная к цели, не меняет числовой прогресс
    await closeSphereOverlay(page);
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-12-10');
    await addTask(page, { title: 'Задача к цели QA', date: '2026-12-10', goal: 'Снижение QA' });
    const task = taskItem(page, 'Задача к цели QA');
    await expect(task).toBeVisible();
    await markTaskDone(task);
    await expect(task).toHaveAttribute('data-status', 'done');

    await clickNav(page, 'Галактика', 'galaxy');
    await openSphereGoals(page, 'Карьера и финансы');
    const goalAfterTask = goalItem(page, 'Снижение QA');
    await expect(goalAfterTask.getByTestId('goal-progress')).toContainText('50%');

    // исправление ошибочной записи: 90 → 80, прогресс 100%, история не дублируется
    const row = goalAfterTask.getByTestId('measurement-history').getByTestId('measurement-row').first();
    await editMeasurement(page, row, 80, 'Исправлено');
    await expect(goalAfterTask.getByTestId('goal-progress')).toContainText('100%');
    await expect(goalAfterTask.getByTestId('measurement-history').getByTestId('measurement-row')).toHaveCount(1);
    await expect(
      goalAfterTask.getByTestId('measurement-history').getByTestId('measurement-row').first(),
    ).toContainText('80');
    await expect(
      goalAfterTask.getByTestId('measurement-history').getByTestId('measurement-row').first(),
    ).toContainText('Исправлено');

    // перевыполнение: 70 при цели 80 (снижение) — показываем 100% и отдельную пометку
    await addMeasurement(goalAfterTask, 70, '2026-12-12', 'Перевыполнение');
    await expect(goalAfterTask.getByTestId('goal-progress')).toContainText('100%');
    await expect(goalAfterTask).toContainText(/перевыполнена/i);
    await expect(goalAfterTask.getByTestId('measurement-history').getByTestId('measurement-row')).toHaveCount(2);
    await expect(page.locator('main#main')).not.toContainText(/NaN|Infinity/);

    await reloadApp(page);
    await expectNoFatalError(page);
    await openRoute(page, 'galaxy');
    await openSphereGoals(page, 'Карьера и финансы');
    const persisted = goalItem(page, 'Снижение QA');
    await expect(persisted.getByTestId('goal-progress')).toContainText('100%');
    await expect(persisted).toContainText(/перевыполнена/i);
    await expect(persisted.getByTestId('measurement-history').getByTestId('measurement-row')).toHaveCount(2);
  });

  test('0→100 @25 = 25%', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    const panel = await openSphereGoals(page, 'Здоровье');
    await createGoalInPanel(page, panel, {
      title: 'Рост QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      unit: 'шаги',
      horizon: 'Квартал',
      startDate: '2026-10-01',
      targetDate: '2026-12-31',
    });
    const goal = goalItem(page, 'Рост QA');
    await expect(goal.getByTestId('goal-progress')).toContainText('нет данных');
    await ensureGoalDetails(goal);
    await addMeasurement(goal, 25, '2026-12-15', 'Синтетическое измерение');
    await expect(goal.getByTestId('goal-progress')).toContainText('25%');
    await expect(page.locator('main#main')).not.toContainText(/NaN|Infinity/);
  });

  test('качественная цель: доля выполненных этапов', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    const panel = await openSphereGoals(page, 'Отдых');
    await createGoalInPanel(page, panel, {
      title: 'Этапы QA',
      metric: 'stages',
      stages: ['Этап 1', 'Этап 2'],
      horizon: 'Год',
    });
    const goal = goalItem(page, 'Этапы QA');
    await expect(goal).toBeVisible();
    await expect(goal.getByTestId('goal-progress')).toContainText('0%');

    const details = await ensureGoalDetails(goal);
    const stage1 = details.getByTestId('stage-row').filter({ hasText: 'Этап 1' });
    const stage2 = details.getByTestId('stage-row').filter({ hasText: 'Этап 2' });
    await expect(stage1).toBeVisible();
    await expect(stage2).toBeVisible();
    await stage1.getByRole('checkbox').check();
    await expect(goal.getByTestId('goal-progress')).toContainText('50%');
    await stage2.getByRole('checkbox').check();
    await expect(goal.getByTestId('goal-progress')).toContainText('100%');
    await stage1.getByRole('checkbox').uncheck();
    await expect(goal.getByTestId('goal-progress')).toContainText('50%');

    await reloadApp(page);
    await openRoute(page, 'galaxy');
    await openSphereGoals(page, 'Отдых');
    await expect(goalItem(page, 'Этапы QA').getByTestId('goal-progress')).toContainText('50%');
    await expect(page.locator('main#main')).not.toContainText(/NaN|Infinity/);
  });
});
