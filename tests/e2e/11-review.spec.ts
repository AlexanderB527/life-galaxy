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
