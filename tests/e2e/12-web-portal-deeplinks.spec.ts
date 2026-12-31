import { test, expect, type Page } from '@playwright/test';
import {
  addTask,
  clickNav,
  createGoalInPanel,
  expectActivePeriod,
  expectHeading,
  expectNoFatalError,
  goalItem,
  hashParams,
  openApp,
  openRoute,
  openSphereGoals,
  readStore,
  screenshot,
  taskItem,
  todayKey,
  constellation,
  waitForAppReady,
  wheelRoot,
} from './helpers';

test.describe('Веб-портал: deep links и история браузера', () => {
  test('галактика: #/galaxy?sphere=&goal=, Back/Forward, прямой заход, невалидные id', async ({ page, context }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);

    // создаём цель, чтобы получить реальные id сферы и цели
    const panel = await openSphereGoals(page, 'Карьера и финансы');
    await createGoalInPanel(page, panel, {
      title: 'Цель deep link QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });
    const spheres = await readStore(page, 'spheres');
    const goals = await readStore(page, 'goals');
    const sphereId = String(spheres.find((row) => row.name === 'Карьера и финансы')?.id ?? '');
    const goalId = String(goals.find((row) => row.title === 'Цель deep link QA')?.id ?? '');
    expect(sphereId).not.toBe('');
    expect(goalId).not.toBe('');

    // чистая спиральная галактика без выбранной сферы (без сайдбара)
    await openRoute(page, 'galaxy');
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.locator('main aside')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    expect(await hashParams(page)).toEqual({});

    // выбор созвездия пишет sphere=<id> в hash-query, зумит систему и добавляет запись истории.
    // v1.8: в центре только созвездие + компактный тулбар, постоянной панели/карточек нет.
    await constellation(page, 'Карьера и финансы').click();
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel-open')).toBeVisible();
    await expect(page.getByTestId('sphere-back')).toBeVisible();
    expect((await hashParams(page)).sphere).toBe(sphereId);

    // Back возвращает к спирали, Forward открывает созвездие снова
    await page.goBack();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(page.getByTestId('sphere-back')).toHaveCount(0);
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    expect((await hashParams(page)).sphere).toBeUndefined();

    await page.goForward();
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    expect((await hashParams(page)).sphere).toBe(sphereId);

    // прямой заход по ссылке в новой вкладке того же профиля открывает сферу и цель (без авто-формы)
    const direct = await context.newPage();
    const directErrors: string[] = [];
    direct.on('pageerror', (error) => directErrors.push(error.message));
    await direct.goto(`/#/galaxy?sphere=${sphereId}&goal=${goalId}`);
    await waitForAppReady(direct);
    await expectNoFatalError(direct);
    await expectHeading(direct, 'Галактика');
    await expect(direct.getByTestId('constellation-root-star')).toBeVisible();
    const directStar = direct.locator(`[data-testid="goal-star"][data-goal-id="${goalId}"]`);
    await expect(directStar).toBeVisible();
    await expect(directStar).toHaveAttribute('data-selected', 'true');
    await expect(directStar).toHaveAttribute('aria-pressed', 'true');
    const directMapStar = direct.locator(`[data-testid="constellation-star"][data-goal-id="${goalId}"]`);
    await expect(directMapStar).toHaveCount(0);
    // deep link не открывает форму цели автоматически; постоянной панели/popover нет
    await expect(direct.getByTestId('goal-form')).toHaveCount(0);
    await expect(direct.getByTestId('goal-popover')).toHaveCount(0);
    await expect(direct.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(direct.getByTestId('sphere-overlay')).toHaveCount(0);
    const directParams = await hashParams(direct);
    expect(directParams.sphere).toBe(sphereId);
    expect(directParams.goal).toBe(goalId);
    expect(directErrors, 'no page errors on direct deep link').toEqual([]);
    await screenshot(direct, testInfo, 'portal-galaxy-goal-deeplink');
    await direct.close();

    // невалидные id: спираль без падения, URL очищается до #/galaxy
    await page.goto('/#/galaxy?sphere=no-such-sphere&goal=no-such-goal');
    await waitForAppReady(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Галактика');
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-back')).toHaveCount(0);
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect.poll(async () => await hashParams(page)).toEqual({});

    // валидная сфера + невалидная цель: созвездие открывается, goal отбрасывается, без падения
    await page.goto(`/#/galaxy?sphere=${sphereId}&goal=no-such-goal`);
    await waitForAppReady(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${goalId}"]`)).toHaveAttribute(
      'data-selected',
      'false',
    );
    await expect(page.getByTestId('goal-form')).toHaveCount(0);
    await expect.poll(async () => (await hashParams(page)).goal).toBeUndefined();
    expect((await hashParams(page)).sphere).toBe(sphereId);

    expect(pageErrors, 'no page errors on invalid deep links').toEqual([]);
  });

  test('Сегодня: #/today?date=&period=, синхронизация с контролами, Back/Forward, невалидные значения', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    await clickNav(page, 'Сегодня', 'today');

    // две задачи в разные дни одной недели/месяца/квартала
    await addTask(page, { title: 'Deep link день QA', date: '2026-12-15' });
    await addTask(page, { title: 'Deep link следующий день QA', date: '2026-12-16' });

    // прямой deep link: неделя
    await page.goto('/#/today?date=2026-12-15&period=week');
    await waitForAppReady(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Сегодня');
    await expect(page.getByTestId('today-date')).toHaveValue('2026-12-15');
    await expectActivePeriod(page, 'week');
    await expect(taskItem(page, 'Deep link день QA')).toBeVisible();
    await expect(taskItem(page, 'Deep link следующий день QA')).toBeVisible();
    expect(await hashParams(page)).toMatchObject({ date: '2026-12-15', period: 'week' });
    await page.evaluate(() => window.scrollTo(0, 0));
    await screenshot(page, testInfo, 'portal-today-week-deeplink');

    // прямой deep link: день (только задача выбранной даты)
    await page.goto('/#/today?date=2026-12-15&period=day');
    await waitForAppReady(page);
    await expect(page.getByTestId('today-date')).toHaveValue('2026-12-15');
    await expectActivePeriod(page, 'day');
    await expect(taskItem(page, 'Deep link день QA')).toBeVisible();
    await expect(taskItem(page, 'Deep link следующий день QA')).toHaveCount(0);

    // прямой deep link: квартал
    await page.goto('/#/today?date=2026-12-15&period=quarter');
    await waitForAppReady(page);
    await expectActivePeriod(page, 'quarter');
    await expect(taskItem(page, 'Deep link день QA')).toBeVisible();
    await expect(taskItem(page, 'Deep link следующий день QA')).toBeVisible();

    // синхронизация контролов с URL + история
    await page.goto('/#/today?date=2026-12-15&period=day');
    await waitForAppReady(page);
    await expect(page.getByTestId('today-date')).toHaveValue('2026-12-15');

    await page.getByTestId('today-date').fill('2026-12-16');
    await expect.poll(async () => (await hashParams(page)).date).toBe('2026-12-16');
    expect((await hashParams(page)).period).toBe('day');
    await expect(taskItem(page, 'Deep link следующий день QA')).toBeVisible();
    await expect(taskItem(page, 'Deep link день QA')).toHaveCount(0);

    await page.getByTestId('period-week').click();
    await expect.poll(async () => (await hashParams(page)).period).toBe('week');
    expect((await hashParams(page)).date).toBe('2026-12-16');
    await expectActivePeriod(page, 'week');
    await expect(taskItem(page, 'Deep link день QA')).toBeVisible();

    // Back: период → day, дата остаётся 16-е
    await page.goBack();
    await expect.poll(async () => (await hashParams(page)).period).toBe('day');
    await expect(page.getByTestId('today-date')).toHaveValue('2026-12-16');
    await expectActivePeriod(page, 'day');

    // Back: дата → 15-е
    await page.goBack();
    await expect.poll(async () => (await hashParams(page)).date).toBe('2026-12-15');
    await expect(page.getByTestId('today-date')).toHaveValue('2026-12-15');

    // Forward: date=16, period=day
    await page.goForward();
    await expect.poll(async () => (await hashParams(page)).date).toBe('2026-12-16');
    await expectActivePeriod(page, 'day');

    // Forward: period=week
    await page.goForward();
    await expect.poll(async () => (await hashParams(page)).period).toBe('week');
    await expectActivePeriod(page, 'week');

    // невалидные значения: дата → сегодня, период → день
    await page.goto('/#/today?date=2026-02-31&period=century');
    await waitForAppReady(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Сегодня');
    await expect(page.getByTestId('today-date')).toHaveValue(todayKey());
    await expectActivePeriod(page, 'day');

    // невалидная дата при валидном периоде: дата → сегодня, период сохраняется
    await page.goto('/#/today?date=not-a-date&period=week');
    await waitForAppReady(page);
    await expect(page.getByTestId('today-date')).toHaveValue(todayKey());
    await expectActivePeriod(page, 'week');

    expect(pageErrors, 'no page errors on today deep links').toEqual([]);
  });
});


test('сохраняет сферу, цель и фокус между картой, списком и карточкой', async ({ page }, testInfo) => {
  await openApp(page);
  const title = 'Цель для возврата фокуса';
  const sphereName = 'Здоровье';
  const panel = await openSphereGoals(page, sphereName);
  await createGoalInPanel(page, panel, {
    title,
    metric: 'stages',
    horizon: 'Квартал',
    stages: ['Проверить переходы'],
  });
  const goal = (await readStore(page, 'goals')).find((record) => record.title === title)!;
  const sphereId = String(goal.sphereId);
  const goalId = String(goal.id);
  const expected = { sphere: sphereId, goal: goalId };
  const views = page.getByRole('group', { name: 'Вид галактики' });
  const mapView = views.getByRole('button', { name: 'Галактика', exact: true });
  const listView = views.getByRole('button', { name: 'Список', exact: true });
  const card = page.getByTestId('goal-form');
  const star = page.locator(`[data-testid="goal-star"][data-goal-id="${goalId}"]`);
  const mapStar = page.locator(`[data-testid="constellation-star"][data-goal-id="${goalId}"]`);
  const listGoal = page.getByRole('button', { name: title, exact: true });
  const mobile = testInfo.project.name.includes('mobile');

  await openRoute(page, 'galaxy');
  if (mobile) {
    await mapStar.tap();
  } else {
    await mapStar.focus();
    await page.keyboard.press('Enter');
  }
  await expect(card).toBeVisible();
  expect(await hashParams(page)).toEqual(expected);
  if (mobile) {
    await card.getByRole('button', { name: 'Отмена', exact: true }).tap();
  } else {
    await page.keyboard.press('Escape');
  }
  await expect(card).toBeHidden();
  await expect(star).toBeFocused();
  await expect(star).toHaveAttribute('aria-pressed', 'true');

  await listView.click();
  const sphereRow = page.getByTestId('sphere-list-item').filter({ hasText: sphereName });
  await expect(sphereRow).toHaveAttribute('aria-current', 'true');
  await expect(listGoal).toBeFocused();
  await expect(listGoal).toHaveAttribute('aria-current', 'true');
  await sphereRow.click();
  expect(await hashParams(page)).toEqual(expected);

  if (mobile) await listGoal.tap();
  else {
    await listGoal.focus();
    await page.keyboard.press('Enter');
  }
  await expect(card).toBeVisible();
  await card.getByRole('button', { name: 'Отмена', exact: true }).click();
  await expect(listGoal).toBeFocused();

  await mapView.click();
  await expect(star).toBeFocused();
  await page.goBack();
  await expect(listGoal).toBeFocused();
  expect(await hashParams(page)).toEqual(expected);
  await page.goForward();
  await expect(star).toBeFocused();
  expect(await hashParams(page)).toEqual(expected);

  await star.click();
  await card.getByRole('link', { name: 'Запланировать действие' }).click();
  await expectHeading(page, 'Сегодня');
  await page.goBack();
  await expect(star).toBeFocused();
  expect(await hashParams(page)).toEqual(expected);

  await page.getByTestId('sphere-back').click();
  await expect(constellation(page, sphereName)).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    page.viewportSize()!.width,
  );
});
