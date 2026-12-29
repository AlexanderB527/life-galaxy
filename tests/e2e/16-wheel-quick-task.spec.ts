import { test, expect } from '@playwright/test';
import {
  addTask,
  byLabel,
  clickNav,
  createGoalInPanel,
  expectHeading,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  expectValidationError,
  openApp,
  openRoute,
  openSphereGoals,
  openTab,
  readStore,
  reloadApp,
  screenshot,
  selectMatching,
  taskItem,
  closeSphereOverlay,
  constellation,
  todayKey,
  wheelRoot,
} from './helpers';

test.describe('v1.5: быстрая постановка задачи из галактики', () => {
  test('созвездие → «Поставить задачу» → задача без цели привязана к сфере, видна в «Сегодня»; reload', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Галактика');
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.locator('main aside')).toHaveCount(0);

    const spheres = await readStore(page, 'spheres');
    const healthRow = spheres.find((row) => row.name === 'Здоровье');
    expect(healthRow, 'Здоровье stored').toBeTruthy();
    const healthId = String(healthRow!.id);

    // выбираем созвездие «Здоровье» клавиатурой (зум + панель сферы)
    const health = constellation(page, 'Здоровье');
    await health.focus();
    await page.keyboard.press('Enter');
    await expect(health).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(wheelRoot(page)).toBeVisible();

    // открываем форму быстрой задачи (клавиатурой)
    const addButton = page.getByTestId('wheel-task-add');
    await expect(addButton).toBeVisible();
    await expect(addButton).toContainText(/Поставить задачу/i);
    await addButton.focus();
    await page.keyboard.press('Enter');
    const form = page.getByTestId('quick-task-form');
    await expect(form).toBeVisible();

    // Escape закрывает форму без создания задачи
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();
    await expect.poll(async () => (await readStore(page, 'tasks')).length).toBe(0);

    // «Отмена» закрывает форму без создания задачи
    await addButton.click();
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: 'Отмена', exact: true }).click();
    await expect(form).toBeHidden();
    await expect.poll(async () => (await readStore(page, 'tasks')).length).toBe(0);

    // снова открываем форму (кликом) для проверки default-значений/валидации/сохранения
    await page.getByTestId('wheel-task-add').click();
    await expect(form).toBeVisible();

    // default дата = сегодня; цель по умолчанию «Без цели»; в пустой сфере других целей нет
    await expect(byLabel(form, 'Дата')).toHaveValue(todayKey());
    const goalSelect = byLabel(form, 'Цель');
    const optionTexts = (await goalSelect.locator('option').allTextContents()).join(' | ');
    expect(optionTexts).toContain('Без цели');
    await expectNoHorizontalOverflow(page, 'quick task form');

    // валидация: пустое название не создаёт задачу
    await form.getByRole('button', { name: /^Добавить задачу$/ }).click();
    await expectValidationError(form);
    await expect(form).toBeVisible();
    await expect.poll(async () => (await readStore(page, 'tasks')).length).toBe(0);

    // заполняем и сохраняем задачу только со сферой (goalId = null)
    await byLabel(form, 'Название задачи').fill('Задача из колеса QA');
    await byLabel(form, 'Дата').fill('2026-12-15');
    await form.getByRole('button', { name: /^Добавить задачу$/ }).click();

    await expect
      .poll(
        async () => {
          const tasks = await readStore(page, 'tasks');
          const task = tasks.find((row) => row.title === 'Задача из колеса QA');
          return task
            ? { date: task.date, sphereId: task.sphereId, goalId: task.goalId, status: task.status }
            : null;
        },
        { timeout: 10_000 },
      )
      .toEqual({ date: '2026-12-15', sphereId: healthId, goalId: null, status: 'planned' });

    // остаёмся на галактике; статус и вкладка «Задачи» панели «О сфере» показывают задачу
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page).toHaveURL(/#\/galaxy/);
    if (await form.isVisible().catch(() => false)) {
      const cancel = form.getByRole('button', { name: /^(Отмена|Закрыть)$/ });
      if ((await cancel.count()) > 0) await cancel.first().click();
    }
    await expect(page.locator('p[role="status"]').filter({ hasText: 'Задача добавлена' })).toContainText(
      'Задача из колеса QA',
    );
    await screenshot(page, testInfo, 'spiral-quick-task-saved');
    await page.getByTestId('sphere-panel-open').click();
    const overlay = page.getByTestId('sphere-overlay');
    await expect(overlay).toBeVisible();
    const panel = overlay.getByTestId('sphere-panel');
    await openTab(panel, 'Задачи');
    await expect(panel).toContainText('Задача из колеса QA');
    await closeSphereOverlay(page);

    // задача видна в «Сегодня» на выбранной дате и привязана к сфере
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-12-15');
    const todayTask = taskItem(page, 'Задача из колеса QA');
    await expect(todayTask).toBeVisible();
    await expect(todayTask).toContainText('Здоровье');
    await expect(todayTask).not.toContainText(/NaN|undefined/);
    await screenshot(page, testInfo, 'spiral-quick-task-today');

    // reload сохраняет задачу и привязку к сфере
    await reloadApp(page);
    await expectNoFatalError(page);
    await page.getByTestId('today-date').fill('2026-12-15');
    const persisted = taskItem(page, 'Задача из колеса QA');
    await expect(persisted).toBeVisible();
    await expect(persisted).toContainText('Здоровье');
  });

  test('быстрая задача с целью: sphereId сферы + goalId, фильтр целей сферы, «Сегодня» с целью проставляет sphereId', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);

    // чужая цель в другой сфере (не должна попасть в select выбранной сферы)
    const healthPanel = await openSphereGoals(page, 'Здоровье');
    await createGoalInPanel(page, healthPanel, {
      title: 'Чужая цель QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });
    await closeSphereOverlay(page);
    // цель выбранной сферы «Карьера и финансы»
    const financePanel = await openSphereGoals(page, 'Карьера и финансы');
    await createGoalInPanel(page, financePanel, {
      title: 'Цель для задачи из колеса QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });
    await closeSphereOverlay(page);

    const spheres = await readStore(page, 'spheres');
    const goals = await readStore(page, 'goals');
    const financeId = String(spheres.find((row) => row.name === 'Карьера и финансы')?.id ?? '');
    const goalId = String(goals.find((row) => row.title === 'Цель для задачи из колеса QA')?.id ?? '');
    expect(financeId).not.toBe('');
    expect(goalId).not.toBe('');

    // чистая спиральная галактика по умолчанию
    await openRoute(page, 'galaxy');
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await constellation(page, 'Карьера и финансы').click();
    await expect(constellation(page, 'Карьера и финансы')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.getByTestId('sphere-panel-open')).toBeVisible();

    await page.getByTestId('wheel-task-add').click();
    const form = page.getByTestId('quick-task-form');
    await expect(form).toBeVisible();
    const goalSelect = byLabel(form, 'Цель');
    const options = (await goalSelect.locator('option').allTextContents()).join(' | ');
    expect(options).toContain('Без цели');
    expect(options).toContain('Цель для задачи из колеса QA');
    expect(options).not.toContain('Чужая цель QA');

    await byLabel(form, 'Название задачи').fill('Задача из колеса с целью QA');
    await byLabel(form, 'Дата').fill('2026-12-16');
    await selectMatching(goalSelect, /Цель для задачи из колеса QA/);
    await screenshot(page, testInfo, 'spiral-quick-task-form');
    await form.getByRole('button', { name: /^Добавить задачу$/ }).click();

    await expect
      .poll(
        async () => {
          const tasks = await readStore(page, 'tasks');
          const task = tasks.find((row) => row.title === 'Задача из колеса с целью QA');
          return task
            ? { date: task.date, sphereId: task.sphereId, goalId: task.goalId, status: task.status }
            : null;
        },
        { timeout: 10_000 },
      )
      .toEqual({ date: '2026-12-16', sphereId: financeId, goalId, status: 'planned' });

    // задача видна в «Сегодня» на дате с целью и сферой
    await clickNav(page, 'Сегодня', 'today');
    await page.getByTestId('today-date').fill('2026-12-16');
    const goalTask = taskItem(page, 'Задача из колеса с целью QA');
    await expect(goalTask).toBeVisible();
    await expect(goalTask).toContainText('Карьера и финансы');
    await expect(goalTask).toContainText('Цель для задачи из колеса QA');

    // reload сохраняет задачу, сферу и цель
    await reloadApp(page);
    await expectNoFatalError(page);
    await page.getByTestId('today-date').fill('2026-12-16');
    await expect(taskItem(page, 'Задача из колеса с целью QA')).toContainText('Карьера и финансы');
    await expect(taskItem(page, 'Задача из колеса с целью QA')).toContainText('Цель для задачи из колеса QA');

    // задача, созданная в «Сегодня» с выбранной целью, получает sphereId цели
    await page.getByTestId('today-date').fill('2026-12-17');
    await addTask(page, {
      title: 'Задача из Сегодня с целью QA',
      date: '2026-12-17',
      goal: 'Цель для задачи из колеса QA',
    });
    await expect
      .poll(
        async () => {
          const tasks = await readStore(page, 'tasks');
          const task = tasks.find((row) => row.title === 'Задача из Сегодня с целью QA');
          return task ? { sphereId: task.sphereId, goalId: task.goalId } : null;
        },
        { timeout: 10_000 },
      )
      .toEqual({ sphereId: financeId, goalId });
    await expect(taskItem(page, 'Задача из Сегодня с целью QA')).toContainText('Карьера и финансы');
  });
});
