import { test, expect, type Page } from '@playwright/test';
import {
  addMeasurement,
  byLabel,
  closeSphereOverlay,
  confirmDelete,
  constellation,
  createGoalInPanel,
  ensureGoalDetails,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  goalItem,
  hashParams,
  openApp,
  openRoute,
  openSphereGoals,
  openTab,
  readStore,
  reloadApp,
  screenshot,
  visibleDialog,
  waitForAppReady,
  wheelRoot,
} from './helpers';

async function mapStarSnapshot(page: Page) {
  return page.evaluate(() => {
    const map = document.querySelector('[data-testid="galaxy-map"]');
    if (!map) return null;
    const mapRect = map.getBoundingClientRect();
    const stars = Array.from(document.querySelectorAll('[data-testid="constellation-star"]')).map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        goal: el.getAttribute('data-goal-id') ?? '',
        insideConstellation: !!el.closest('[data-testid="constellation"]'),
        left: rect.left - mapRect.left,
        top: rect.top - mapRect.top,
        right: rect.right - mapRect.left,
        bottom: rect.bottom - mapRect.top,
        width: rect.width,
        height: rect.height,
      };
    });
    return { width: mapRect.width, height: mapRect.height, stars };
  });
}

async function expectMapStarsInside(page: Page, expected: number): Promise<void> {
  const snapshot = await mapStarSnapshot(page);
  expect(snapshot, 'galaxy-map snapshot').not.toBeNull();
  expect(snapshot!.stars, 'constellation-star count').toHaveLength(expected);
  for (const star of snapshot!.stars) {
    expect(star.insideConstellation, 'constellation-star is sibling of constellation button').toBe(false);
    expect(star.left, `map star ${star.goal} left inside galaxy`).toBeGreaterThanOrEqual(-6);
    expect(star.top, `map star ${star.goal} top inside galaxy`).toBeGreaterThanOrEqual(-6);
    expect(star.right, `map star ${star.goal} right inside galaxy`).toBeLessThanOrEqual(snapshot!.width + 6);
    expect(star.bottom, `map star ${star.goal} bottom inside galaxy`).toBeLessThanOrEqual(snapshot!.height + 6);
  }
}

async function expectMapStarHitTargets44(page: Page): Promise<void> {
  const boxes = await page.getByTestId('constellation-star').evaluateAll((els) =>
    els.map((el) => {
      const rect = el.getBoundingClientRect();
      return { goal: el.getAttribute('data-goal-id'), width: rect.width, height: rect.height };
    }),
  );
  expect(boxes.length).toBeGreaterThan(0);
  for (const box of boxes) {
    expect(box.width, `hit target width of constellation-star ${box.goal}`).toBeGreaterThanOrEqual(43.5);
    expect(box.height, `hit target height of constellation-star ${box.goal}`).toBeGreaterThanOrEqual(43.5);
  }
}

async function branchPairs(page: Page, testId: 'constellation-branch' | 'goal-branch'): Promise<string[]> {
  const pairs = await page.getByTestId(testId).evaluateAll((els) =>
    els.map((el) => `${el.getAttribute('data-from-id')}->${el.getAttribute('data-to-id')}`),
  );
  return pairs.sort();
}

async function expectStarsInside(page: Page, expectedStars: number): Promise<void> {
  const snapshot = await page.evaluate(() => {
    const map = document.querySelector('[data-testid="galaxy-map"]');
    if (!map) return null;
    const mapRect = map.getBoundingClientRect();
    const stars = Array.from(
      document.querySelectorAll('[data-testid="constellation-root-star"], [data-testid="goal-star"]'),
    ).map((el) => {
      const rect = el.getBoundingClientRect();
      return {
        tag: el.getAttribute('data-testid') ?? '',
        goal: el.getAttribute('data-goal-id') ?? '',
        left: rect.left - mapRect.left,
        top: rect.top - mapRect.top,
        right: rect.right - mapRect.left,
        bottom: rect.bottom - mapRect.top,
      };
    });
    return { width: mapRect.width, height: mapRect.height, stars };
  });
  expect(snapshot, 'galaxy-map snapshot').not.toBeNull();
  expect(snapshot!.stars, 'zoom stars count').toHaveLength(expectedStars);
  for (const star of snapshot!.stars) {
    const label = `${star.tag}${star.goal ? ` (${star.goal})` : ''}`;
    expect(star.left, `${label} left inside galaxy`).toBeGreaterThanOrEqual(-6);
    expect(star.top, `${label} top inside galaxy`).toBeGreaterThanOrEqual(-6);
    expect(star.right, `${label} right inside galaxy`).toBeLessThanOrEqual(snapshot!.width + 6);
    expect(star.bottom, `${label} bottom inside galaxy`).toBeLessThanOrEqual(snapshot!.height + 6);
  }
}

async function idsByTitle(page: Page): Promise<Map<string, string>> {
  const goals = await readStore(page, 'goals');
  return new Map(goals.map((row) => [String(row.title), String(row.id)]));
}

async function zoomTransform(page: Page): Promise<string> {
  return page.locator('.spiral-zoom-layer').evaluate((el) => (el as SVGElement).style.transform);
}

test.describe('v1.7/v1.8: звёзды-цели на карте и форма цели поверх созвездия (без постоянной панели)', () => {
  test('карта без зума: constellation-star/branch по сферам, live-обновление (через оверлей «О сфере»), hit-area ≥44px, без overflow', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('goal-popover')).toHaveCount(0);

    // пустой профиль: на карте нет звёзд целей и веток
    await expect(page.getByTestId('constellation-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(0);

    const spheres = await readStore(page, 'spheres');
    const healthId = String(spheres.find((row) => row.name === 'Здоровье')?.id ?? '');
    const restId = String(spheres.find((row) => row.name === 'Отдых')?.id ?? '');
    expect(healthId).not.toBe('');
    expect(restId).not.toBe('');

    // создаём A (root) и B (child) в сфере «Здоровье» через оверлей панели сферы
    const panel = await openSphereGoals(page, 'Здоровье');
    await createGoalInPanel(page, panel, {
      title: 'Цель карты A',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });
    await createGoalInPanel(page, panel, {
      title: 'Подцель карты B',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Квартал',
      parent: 'Цель карты A',
    });
    const ids = await idsByTitle(page);
    const aId = ids.get('Цель карты A') ?? '';
    const bId = ids.get('Подцель карты B') ?? '';
    expect(aId).not.toBe('');
    expect(bId).not.toBe('');
    await closeSphereOverlay(page);

    // возвращаемся на основную карту без зума
    await openRoute(page, 'galaxy');
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('constellation-star')).toHaveCount(2);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(2);
    const starA = page.locator(`[data-testid="constellation-star"][data-goal-id="${aId}"]`);
    const starB = page.locator(`[data-testid="constellation-star"][data-goal-id="${bId}"]`);
    await expect(starA).toBeVisible();
    await expect(starB).toBeVisible();
    await expect(starA).toHaveAttribute('data-sphere-id', healthId);
    await expect(starA).toHaveAttribute('role', 'button');
    await expect(starA).toHaveAttribute('aria-label', 'Цель: Цель карты A');
    await expect(starA).toHaveAttribute('data-selected', 'false');
    await expect(starB).toHaveAttribute('aria-label', 'Цель: Подцель карты B');
    // у сферы без целей звёзд нет
    await expect(page.locator(`[data-testid="constellation-star"][data-sphere-id="${restId}"]`)).toHaveCount(0);
    // ветки: только реальные связи root→A, A→B
    expect(await branchPairs(page, 'constellation-branch')).toEqual([`${aId}->${bId}`, `root->${aId}`].sort());
    await expectMapStarsInside(page, 2);
    await expectMapStarHitTargets44(page);
    await expectNoHorizontalOverflow(page, 'map with goal stars');
    await screenshot(page, testInfo, 'spiral-map-goal-stars');

    // добавление цели C (top-level) через оверлей «О сфере» → карта обновляется
    await constellation(page, 'Здоровье').click();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await page.getByTestId('sphere-panel-open').click();
    const overlay = page.getByTestId('sphere-overlay');
    await expect(overlay).toBeVisible();
    const zoomPanel = overlay.getByTestId('sphere-panel');
    await openTab(zoomPanel, 'Цели');
    await createGoalInPanel(page, zoomPanel, {
      title: 'Цель карты C',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });
    const cId = (await idsByTitle(page)).get('Цель карты C') ?? '';
    expect(cId).not.toBe('');
    await closeSphereOverlay(page);
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-star')).toHaveCount(3);
    await expect(page.locator(`[data-testid="constellation-star"][data-goal-id="${cId}"]`)).toBeVisible();
    await expect(page.getByTestId('constellation-branch')).toHaveCount(3);
    expect(await branchPairs(page, 'constellation-branch')).toEqual(
      [`${aId}->${bId}`, `root->${aId}`, `root->${cId}`].sort(),
    );

    // архивация B → звезда B и ветка A→B исчезают с карты
    await constellation(page, 'Здоровье').click();
    await page.getByTestId('sphere-panel-open').click();
    await expect(overlay).toBeVisible();
    const archivePanel = overlay.getByTestId('sphere-panel');
    await openTab(archivePanel, 'Цели');
    await goalItem(page, 'Подцель карты B').getByTestId('goal-archive').click();
    await expect
      .poll(async () => {
        const rows = await readStore(page, 'goals');
        return rows.find((row) => row.id === bId)?.status;
      })
      .toBe('archived');
    await closeSphereOverlay(page);
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-star')).toHaveCount(2);
    await expect(page.locator(`[data-testid="constellation-star"][data-goal-id="${bId}"]`)).toHaveCount(0);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(2);
    expect(await branchPairs(page, 'constellation-branch')).toEqual([`root->${aId}`, `root->${cId}`].sort());

    // удаление C → остаётся только A
    await constellation(page, 'Здоровье').click();
    await page.getByTestId('sphere-panel-open').click();
    await expect(overlay).toBeVisible();
    const deletePanel = overlay.getByTestId('sphere-panel');
    await openTab(deletePanel, 'Цели');
    await goalItem(page, 'Цель карты C').getByTestId('goal-delete').click();
    const dialog = visibleDialog(page);
    await expect(dialog).toBeVisible();
    await confirmDelete(page);
    await expect.poll(async () => (await readStore(page, 'goals')).length).toBe(2);
    await closeSphereOverlay(page);
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-star')).toHaveCount(1);
    await expect(page.locator(`[data-testid="constellation-star"][data-goal-id="${aId}"]`)).toBeVisible();
    await expect(page.getByTestId('constellation-branch')).toHaveCount(1);
    expect(await branchPairs(page, 'constellation-branch')).toEqual([`root->${aId}`]);
    await expectMapStarsInside(page, 1);
    await expectNoHorizontalOverflow(page, 'map after archive/delete');

    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('constellation-star')).toHaveCount(1);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(1);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('goal-popover')).toHaveCount(0);
    expect(pageErrors, 'no page errors').toEqual([]);
  });

  test('клик по звезде открывает goal-form поверх созвездия: поля предзаполнены, прогресс 50% / нет данных / перевыполнена; Отмена/Escape; переключение; сохранение; создание подцели; reload deep link', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    const spheres = await readStore(page, 'spheres');
    const healthId = String(spheres.find((row) => row.name === 'Здоровье')?.id ?? '');
    expect(healthId).not.toBe('');

    // готовим цели: A с измерением (100→80 @90 = 50%), C без данных, D с горизонтом day
    const panel = await openSphereGoals(page, 'Здоровье');
    await createGoalInPanel(page, panel, {
      title: 'Цель прогресса QA',
      description: 'Синтетическое описание цели',
      metric: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 80,
      horizon: 'Год',
    });
    const goalA = goalItem(page, 'Цель прогресса QA');
    await ensureGoalDetails(goalA);
    await addMeasurement(goalA, 90, '2026-12-10', 'Замер QA');
    await createGoalInPanel(page, panel, {
      title: 'Цель без данных QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });
    await createGoalInPanel(page, panel, {
      title: 'Дневная цель QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'День',
    });
    await closeSphereOverlay(page);
    const ids = await idsByTitle(page);
    const aId = ids.get('Цель прогресса QA') ?? '';
    const cId = ids.get('Цель без данных QA') ?? '';
    const dId = ids.get('Дневная цель QA') ?? '';
    expect(aId && cId && dId).toBeTruthy();

    // основная карта без зума
    await openRoute(page, 'galaxy');
    await expect(page.getByTestId('constellation-star')).toHaveCount(3);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(3);

    // клик по звезде A на карте → зум + модальная форма цели (goal-form) с прогрессом 50%
    const mapStarA = page.locator(`[data-testid="constellation-star"][data-goal-id="${aId}"]`);
    await mapStarA.click();
    const form = page.getByTestId('goal-form');
    await expect(form).toBeVisible();
    await expect(page.getByTestId('goal-popover')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    expect((await hashParams(page)).sphere).toBe(healthId);
    expect((await hashParams(page)).goal).toBe(aId);
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    // В приближении остаются только звёзды выбранного созвездия без дубликатов с общей карты.
    await expect(page.getByTestId('constellation-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-backdrop')).toHaveCount(1);
    // предзаполненные поля и прогресс
    await expect(byLabel(form, 'Название', 'Название цели')).toHaveValue('Цель прогресса QA');
    await expect(byLabel(form, 'Описание')).toHaveValue('Синтетическое описание цели');
    await expect(byLabel(form, 'Базовое значение', 'Стартовое значение')).toHaveValue('100');
    await expect(byLabel(form, 'Целевое значение')).toHaveValue('80');
    await expect(byLabel(form, 'Горизонт')).toHaveValue('year');
    await expect(byLabel(form, 'Родитель')).toHaveValue('');
    const progress = form.getByTestId('goal-form-progress');
    await expect(progress).toContainText('50%');
    await expect(progress).not.toContainText(/NaN|Infinity/);
    await expect(form.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
    await expect(form.getByRole('button', { name: 'Отмена', exact: true })).toBeVisible();
    await screenshot(page, testInfo, 'spiral-goal-form-progress');

    // Escape закрывает форму без изменений; выбор/URL остаются; повторный клик открывает снова
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();
    expect((await hashParams(page)).goal).toBe(aId);
    await page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`).click();
    await expect(form).toBeVisible();
    await form.getByRole('button', { name: 'Отмена', exact: true }).click();
    await expect(form).toBeHidden();

    // переключение: клик по другой звезде C в зуме → форма с данными C, прогресс «нет данных»
    await page.locator(`[data-testid="goal-star"][data-goal-id="${cId}"]`).click();
    await expect(form).toBeVisible();
    await expect(byLabel(form, 'Название', 'Название цели')).toHaveValue('Цель без данных QA');
    await expect(byLabel(form, 'Описание')).toHaveValue('');
    await expect(form.getByTestId('goal-form-progress')).toContainText('нет данных');
    await expect(form.getByTestId('goal-form-progress')).not.toContainText(/NaN|Infinity/);
    await expect.poll(async () => (await hashParams(page)).goal).toBe(cId);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${cId}"]`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await screenshot(page, testInfo, 'spiral-goal-form-nodata');
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();

    // Цель с горизонтом day допускает подцели и открывается для редактирования.
    await expect(page.locator(`[data-testid="goal-add-subgoal"][data-goal-id="${dId}"]`)).toHaveCount(1);
    await expect(page.locator(`[data-testid="goal-add-subgoal"][data-goal-id="${aId}"]`)).toHaveCount(1);
    await page.locator(`[data-testid="goal-star"][data-goal-id="${dId}"]`).click();
    await expect(form).toBeVisible();
    await expect(byLabel(form, 'Название', 'Название цели')).toHaveValue('Дневная цель QA');
    await expect(byLabel(form, 'Горизонт')).toHaveValue('day');
    await expect(form.getByTestId('goal-form-progress')).toContainText('нет данных');
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();

    // редактирование и сохранение: меняется название в звезде/форме/IndexedDB, прогресс и описание сохраняются
    await page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`).click();
    await expect(form).toBeVisible();
    await byLabel(form, 'Название', 'Название цели').fill('Цель прогресса QA (ред.)');
    await form.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(form).toBeHidden();
    await expect.poll(async () => (await hashParams(page)).goal).toBe(aId);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`)).toHaveAttribute(
      'aria-label',
      'Цель: Цель прогресса QA (ред.)',
    );
    await expect(mapStarA).toHaveCount(0);
    const editedGoal = (await readStore(page, 'goals')).find((row) => row.id === aId);
    expect(editedGoal?.title).toBe('Цель прогресса QA (ред.)');
    expect(editedGoal?.description).toBe('Синтетическое описание цели');

    // перевыполнение в форме: добавляем измерение 70 (цель 80, снижение) → 100% и «перевыполнена»
    await page.getByTestId('sphere-panel-open').click();
    const overlay = page.getByTestId('sphere-overlay');
    await expect(overlay).toBeVisible();
    const overlayPanel = overlay.getByTestId('sphere-panel');
    await openTab(overlayPanel, 'Цели');
    await addMeasurement(goalItem(page, 'Цель прогресса QA (ред.)'), 70, '2026-12-12', 'Перевыполнение');
    await closeSphereOverlay(page);
    await page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`).click();
    await expect(form).toBeVisible();
    const progressOver = form.getByTestId('goal-form-progress');
    await expect(progressOver).toContainText('100%');
    await expect(progressOver).toContainText(/перевыполнена/i);
    await expect(progressOver).not.toContainText(/NaN|Infinity/);
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();

    // создание подцели кнопкой goal-add-subgoal у A → goal-form create с предзаполненными Родитель/Горизонт
    const transformBefore = await zoomTransform(page);
    await page.locator(`[data-testid="goal-add-subgoal"][data-goal-id="${aId}"]`).click();
    await expect(form).toBeVisible();
    await expect(byLabel(form, 'Название', 'Название цели')).toHaveValue('');
    await expect(byLabel(form, 'Родитель')).toHaveValue(aId);
    await expect(byLabel(form, 'Горизонт')).toHaveValue('quarter');
    await byLabel(form, 'Горизонт').selectOption('year');
    await expect(byLabel(form, 'Родитель')).toHaveValue(aId);
    await expect(form.getByTestId('goal-form-progress')).toContainText('нет данных');
    await expect(form.getByRole('button', { name: 'Создать цель', exact: true })).toBeVisible();
    await screenshot(page, testInfo, 'spiral-goal-form-subgoal');
    await byLabel(form, 'Название', 'Название цели').fill('Подцель из формы QA');
    await form.getByRole('button', { name: 'Создать цель', exact: true }).click();
    await expect(form).toBeHidden();
    await expect.poll(async () => (await readStore(page, 'goals')).length).toBe(4);
    const allGoals = await readStore(page, 'goals');
    const sub = allGoals.find((row) => row.title === 'Подцель из формы QA');
    expect(sub, 'подцель создана').toBeTruthy();
    const subId = String(sub!.id);
    expect(sub!.parentId).toBe(aId);
    expect(sub!.horizon).toBe('year');
    expect(sub!.sphereId).toBe(healthId);

    // новая звезда/ветка сразу; hash на подцель; зум пересчитан и все звёзды в bounds
    await expect.poll(async () => (await hashParams(page)).goal).toBe(subId);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${subId}"]`)).toBeVisible();
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${subId}"]`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId('constellation-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(0);
    await expect(page.getByTestId('goal-branch')).toHaveCount(4);
    expect(await branchPairs(page, 'goal-branch')).toEqual(
      [`${aId}->${subId}`, `root->${aId}`, `root->${cId}`, `root->${dId}`].sort(),
    );
    await expectStarsInside(page, 5);
    expect(await zoomTransform(page), 'зум пересчитан после добавления подцели').not.toBe(transformBefore);
    await expectNoHorizontalOverflow(page, 'zoomed constellation after adding subgoal');

    // назад к спирали: новая звезда и ветка видны на карте
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-star')).toHaveCount(4);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(4);
    await expect(mapStarA).toHaveAttribute('aria-label', 'Цель: Цель прогресса QA (ред.)');
    expect(await branchPairs(page, 'constellation-branch')).toEqual(
      [`${aId}->${subId}`, `root->${aId}`, `root->${cId}`, `root->${dId}`].sort(),
    );
    await expect(page.locator(`[data-testid="constellation-star"][data-goal-id="${subId}"]`)).toBeVisible();
    await expectMapStarsInside(page, 4);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);

    // reload с deep link на подцель: зум/выбор/структура сохраняются, форма автоматически не открывается
    await page.goto(`/#/galaxy?sphere=${healthId}&goal=${subId}`);
    await waitForAppReady(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('goal-form')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('goal-popover')).toHaveCount(0);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${subId}"]`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId('constellation-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(0);
    await expect(page.getByTestId('goal-star')).toHaveCount(4);
    await expect(page.getByTestId('goal-branch')).toHaveCount(4);
    await expectStarsInside(page, 5);
    await expect.poll(async () => (await hashParams(page)).goal).toBe(subId);
    expect(pageErrors, 'no page errors').toEqual([]);
  });
});
