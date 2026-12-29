import { test, expect } from '@playwright/test';
import {
  addTask,
  byLabel,
  clickNav,
  closeSphereOverlay,
  createGoalInPanel,
  currentGoalDialog,
  expectNoFatalError,
  expectValidationError,
  fillGoalForm,
  goalItem,
  openApp,
  openSphereGoals,
  readStore,
  reloadApp,
  selectMatching,
  submitDialog,
  taskItem,
} from './helpers';

test.describe('AC2: иерархия целей и валидация', () => {
  test('годовая → квартальная → месячная → недельная цель и дневная задача', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    const panel = await openSphereGoals(page, 'Карьера и финансы');

    await createGoalInPanel(page, panel, {
      title: 'Годовая цель QA',
      description: 'Синтетическое описание',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 80,
      unit: 'баллы',
      horizon: 'Год',
      startDate: '2026-01-01',
      targetDate: '2026-12-31',
    });
    await expect(goalItem(page, 'Годовая цель QA')).toBeVisible();

    await createGoalInPanel(page, panel, {
      title: 'Квартальная цель QA',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 90,
      horizon: 'Квартал',
      parent: 'Годовая цель QA',
      startDate: '2026-01-01',
      targetDate: '2026-03-31',
    });
    await expect(goalItem(page, 'Квартальная цель QA')).toBeVisible();

    await createGoalInPanel(page, panel, {
      title: 'Месячная цель QA',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 94,
      horizon: 'Месяц',
      parent: 'Квартальная цель QA',
      startDate: '2026-01-01',
      targetDate: '2026-01-31',
    });
    await expect(goalItem(page, 'Месячная цель QA')).toBeVisible();

    await createGoalInPanel(page, panel, {
      title: 'Недельная цель QA',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 97,
      horizon: 'Неделя',
      parent: 'Месячная цель QA',
      startDate: '2026-01-05',
      targetDate: '2026-01-11',
    });
    await expect(goalItem(page, 'Недельная цель QA')).toBeVisible();

    // дневная задача, привязанная к недельной цели
    await closeSphereOverlay(page);
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-01-05');
    await addTask(page, { title: 'Дневная задача QA', date: '2026-01-05', goal: 'Недельная цель QA' });
    const task = taskItem(page, 'Дневная задача QA');
    await expect(task).toBeVisible();
    await expect(task).toContainText('Недельная цель QA');

    // проверяем реальные связи в IndexedDB
    const goals = await readStore(page, 'goals');
    const byTitle = new Map(goals.map((goal) => [String(goal.title), goal]));
    const year = byTitle.get('Годовая цель QA');
    const quarter = byTitle.get('Квартальная цель QA');
    const month = byTitle.get('Месячная цель QA');
    const week = byTitle.get('Недельная цель QA');
    expect(year && quarter && month && week, 'all 4 goals stored').toBeTruthy();
    expect(quarter!.parentId).toBe(year!.id);
    expect(month!.parentId).toBe(quarter!.id);
    expect(week!.parentId).toBe(month!.id);
    expect([year!.horizon, quarter!.horizon, month!.horizon, week!.horizon]).toEqual([
      'year',
      'quarter',
      'month',
      'week',
    ]);
    expect(year!.sphereId).toBe(quarter!.sphereId);
    expect(year!.metricType).toBe('numeric');
    expect(year!.direction).toBe('decrease');
    expect(year!.baseline).toBe(100);
    expect(year!.target).toBe(80);
    const tasks = await readStore(page, 'tasks');
    const storedTask = tasks.find((row) => row.title === 'Дневная задача QA');
    expect(storedTask, 'task stored').toBeTruthy();
    expect(storedTask!.goalId).toBe(week!.id);
    expect(storedTask!.date).toBe('2026-01-05');

    // reload сохраняет иерархию и задачу
    await reloadApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-01-05');
    await expect(taskItem(page, 'Дневная задача QA')).toContainText('Недельная цель QA');
  });

  test('валидация: циклы и неподходящий родитель, сроки, числовой диапазон', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    const panel = await openSphereGoals(page, 'Здоровье');

    await createGoalInPanel(page, panel, {
      title: 'Родитель QA',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 80,
      horizon: 'Год',
      startDate: '2026-01-01',
      targetDate: '2026-12-31',
    });
    await createGoalInPanel(page, panel, {
      title: 'Ребёнок QA',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 90,
      horizon: 'Квартал',
      parent: 'Родитель QA',
      startDate: '2026-01-01',
      targetDate: '2026-06-30',
    });

    // цикл: потомок не предлагается как родитель при редактировании родителя
    const parentCard = goalItem(page, 'Родитель QA');
    await parentCard.getByTestId('goal-edit').click();
    const editDialog = await currentGoalDialog(page);
    const editParent = byLabel(editDialog, 'Родитель');
    const optionLabels = await editParent.locator('option').allTextContents();
    expect(optionLabels.join(' | ')).not.toContain('Ребёнок QA');
    await editDialog.getByRole('button', { name: 'Отмена', exact: true }).click();
    await expect(editDialog).toBeHidden();

    // нельзя создать дочернюю цель с горизонтом не выше родителя
    await panel.getByRole('button', { name: /Создать цель|Добавить цель/ }).first().click();
    const dialog = await currentGoalDialog(page);
    await selectMatching(byLabel(dialog, 'Горизонт'), /^Год/);
    const parentOptionsForYear = (await byLabel(dialog, 'Родитель').locator('option').allTextContents()).join(' | ');
    expect(parentOptionsForYear).not.toContain('Родитель QA');
    await selectMatching(byLabel(dialog, 'Горизонт'), /^Квартал/);
    await byLabel(dialog, 'Название', 'Название цели').fill('Некорректная цель QA');
    await selectMatching(byLabel(dialog, 'Тип метрики'), /Числов/);
    await selectMatching(byLabel(dialog, 'Направление'), /Снижен/);
    await selectMatching(byLabel(dialog, 'Родитель'), /Родитель QA/);
    await byLabel(dialog, 'Дата начала').fill('2026-03-01');
    await byLabel(dialog, 'Целевая дата').fill('2026-02-01');
    await byLabel(dialog, 'Базовое значение', 'Стартовое значение').fill('100');
    await byLabel(dialog, 'Целевое значение').fill('80');
    await submitDialog(dialog);
    await expectValidationError(dialog);
    await expect(dialog).toBeVisible();

    // срок ребёнка позже срока родителя (parent targetDate = 2026-12-31)
    await byLabel(dialog, 'Дата начала').fill('2026-01-01');
    await byLabel(dialog, 'Целевая дата').fill('2027-06-30');
    await submitDialog(dialog);
    await expectValidationError(dialog);
    await expect(dialog).toBeVisible();

    // numeric: target должен быть меньше baseline при снижении (равенство недопустимо)
    await byLabel(dialog, 'Целевая дата').fill('2026-06-30');
    await byLabel(dialog, 'Целевое значение').fill('100');
    await submitDialog(dialog);
    await expectValidationError(dialog);
    await expect(dialog).toBeVisible();

    // исправленная цель сохраняется
    await byLabel(dialog, 'Целевое значение').fill('80');
    await fillGoalForm(dialog, {
      title: 'Исправленная цель QA',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 80,
      horizon: 'Квартал',
      parent: 'Родитель QA',
      startDate: '2026-01-01',
      targetDate: '2026-06-30',
    });
    await submitDialog(dialog);
    await expect(dialog).toBeHidden();
    await expect(goalItem(page, 'Исправленная цель QA')).toBeVisible();
    await expect(goalItem(page, 'Некорректная цель QA')).toHaveCount(0);
  });
});
