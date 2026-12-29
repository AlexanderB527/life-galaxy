import { test, expect, type Page } from '@playwright/test';
import {
  addMeasurement,
  byLabel,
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

async function expectPopoverLayout(page: Page): Promise<void> {
  const layout = await page.evaluate(() => {
    const map = document.querySelector('[data-testid="galaxy-map"]')!;
    const pop = document.querySelector('[data-testid="goal-popover"]')!;
    const panel = document.querySelector('[data-testid="sphere-panel"]')!;
    const m = map.getBoundingClientRect();
    const p = pop.getBoundingClientRect();
    const pan = panel.getBoundingClientRect();
    const overlapW = Math.min(p.right, pan.right) - Math.max(p.left, pan.left);
    const overlapH = Math.min(p.bottom, pan.bottom) - Math.max(p.top, pan.top);
    return {
      map: { left: m.left, top: m.top, right: m.right, bottom: m.bottom, width: m.width },
      pop: { left: p.left, top: p.top, right: p.right, bottom: p.bottom, width: p.width, height: p.height },
      panelOverlap: overlapW > 0.5 && overlapH > 0.5,
      popoverFocus: document.activeElement === pop || pop.contains(document.activeElement),
      insideMap:
        p.left >= m.left - 2 &&
        p.top >= m.top - 2 &&
        p.right <= m.right + 2 &&
        p.bottom <= m.bottom + 2,
    };
  });
  expect(layout.popoverFocus, 'фокус на поповере при открытии').toBe(true);
  expect(layout.insideMap, `поповер внутри карты (${JSON.stringify(layout.pop)} vs ${JSON.stringify(layout.map)})`).toBe(true);
  expect(layout.pop.width, 'поповер не шире карты').toBeLessThanOrEqual(layout.map.width);
  expect(layout.panelOverlap, 'поповер не перекрывает панель сферы').toBe(false);
}

async function idsByTitle(page: Page): Promise<Map<string, string>> {
  const goals = await readStore(page, 'goals');
  return new Map(goals.map((row) => [String(row.title), String(row.id)]));
}

test.describe('v1.7: звёзды-цели на карте и поповер цели поверх созвездия', () => {
  test('карта без зума: constellation-star/branch по сферам, live-обновление при добавлении/архивации/удалении цели, hit-area ≥44px, без overflow', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);

    // пустой профиль: на карте нет звёзд целей и веток
    await expect(page.getByTestId('constellation-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(0);

    const spheres = await readStore(page, 'spheres');
    const healthId = String(spheres.find((row) => row.name === 'Здоровье')?.id ?? '');
    const restId = String(spheres.find((row) => row.name === 'Отдых')?.id ?? '');
    expect(healthId).not.toBe('');
    expect(restId).not.toBe('');

    // создаём A (root) и B (child) в сфере «Здоровье» через панель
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

    // возвращаемся на основную карту без зума
    await openRoute(page, 'galaxy');
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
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

    // добавление цели C (top-level) через панель в зуме → карта обновляется
    await constellation(page, 'Здоровье').click();
    const zoomPanel = page.getByTestId('sphere-panel');
    await expect(zoomPanel).toBeVisible();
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
    await goalItem(page, 'Подцель карты B').getByTestId('goal-archive').click();
    await expect
      .poll(async () => {
        const rows = await readStore(page, 'goals');
        return rows.find((row) => row.id === bId)?.status;
      })
      .toBe('archived');
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-star')).toHaveCount(2);
    await expect(page.locator(`[data-testid="constellation-star"][data-goal-id="${bId}"]`)).toHaveCount(0);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(2);
    expect(await branchPairs(page, 'constellation-branch')).toEqual([`root->${aId}`, `root->${cId}`].sort());

    // удаление C → остаётся только A
    await constellation(page, 'Здоровье').click();
    await goalItem(page, 'Цель карты C').getByTestId('goal-delete').click();
    const dialog = visibleDialog(page);
    await expect(dialog).toBeVisible();
    await confirmDelete(page);
    await expect.poll(async () => (await readStore(page, 'goals')).length).toBe(2);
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
    expect(pageErrors, 'no page errors').toEqual([]);
  });

  test('поповер цели: клик по звезде на карте/в зуме, прогресс 50% и «нет данных», закрытие/Escape, переключение, редактирование, добавление подцели, reload', async ({ page }, testInfo) => {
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
    const ids = await idsByTitle(page);
    const aId = ids.get('Цель прогресса QA') ?? '';
    const cId = ids.get('Цель без данных QA') ?? '';
    const dId = ids.get('Дневная цель QA') ?? '';
    expect(aId && cId && dId).toBeTruthy();

    // основная карта без зума
    await openRoute(page, 'galaxy');
    await expect(page.getByTestId('constellation-star')).toHaveCount(3);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(3);

    // клик по звезде A на карте → зум + поповер поверх созвездия
    const mapStarA = page.locator(`[data-testid="constellation-star"][data-goal-id="${aId}"]`);
    await mapStarA.click();
    const popover = page.getByTestId('goal-popover');
    await expect(popover).toBeVisible();
    await expect(popover).toHaveAttribute('role', 'dialog');
    await expect(popover).toHaveAttribute('aria-label', 'Цель: Цель прогресса QA');
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Цель прогресса QA');
    await expect(page.getByTestId('goal-popover-description')).toHaveText('Синтетическое описание цели');
    await expect(page.getByTestId('goal-popover-progress')).toContainText('50%');
    await expect(popover).not.toContainText(/NaN|undefined/);
    await expect(popover).toContainText('Год');
    await expect(popover).toContainText('Активна');
    const closeButton = page.getByTestId('goal-popover-close');
    await expect(closeButton).toHaveAttribute('aria-label', 'Закрыть');
    const closeBox = await closeButton.boundingBox();
    expect(closeBox!.width).toBeGreaterThanOrEqual(43.5);
    expect(closeBox!.height).toBeGreaterThanOrEqual(43.5);
    // выбраны сфера и цель, спираль/созвездие под поповером, панель сферы на месте
    expect((await hashParams(page)).sphere).toBe(healthId);
    expect((await hashParams(page)).goal).toBe(aId);
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.getByTestId('constellation-backdrop')).toHaveCount(1);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`)).toHaveAttribute(
      'data-selected',
      'true',
    );
    await expect(page.getByTestId('sphere-panel')).toBeVisible();
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);
    await expectPopoverLayout(page);
    await expectNoHorizontalOverflow(page, 'goal popover over constellation');
    await expectStarsInside(page, 4);
    await screenshot(page, testInfo, 'spiral-goal-popover');

    // переключение на звезду C в зуме → содержимое поповера меняется, «нет данных»
    await page.locator(`[data-testid="goal-star"][data-goal-id="${cId}"]`).click();
    await expect(popover).toHaveAttribute('aria-label', 'Цель: Цель без данных QA');
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Цель без данных QA');
    await expect(page.getByTestId('goal-popover-description')).toHaveText('Описание не добавлено');
    await expect(page.getByTestId('goal-popover-progress')).toContainText('нет данных');
    await expect(page.getByTestId('goal-popover-progress')).not.toContainText(/NaN|Infinity/);
    await expect.poll(async () => (await hashParams(page)).goal).toBe(cId);
    await expectPopoverLayout(page);
    await screenshot(page, testInfo, 'spiral-goal-popover-nodata');

    // закрытие кнопкой: поповер скрыт, выбор/URL могут остаться; повторный клик открывает снова
    await closeButton.click();
    await expect(popover).toHaveCount(0);
    expect((await hashParams(page)).goal).toBe(cId);
    await page.locator(`[data-testid="goal-star"][data-goal-id="${cId}"]`).click();
    await expect(popover).toBeVisible();
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Цель без данных QA');

    // Escape закрывает поповер
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);
    await page.locator(`[data-testid="goal-star"][data-goal-id="${cId}"]`).click();
    await expect(popover).toBeVisible();

    // цель с горизонтом day: кнопки «Добавить подцель» в поповере нет
    await page.locator(`[data-testid="goal-star"][data-goal-id="${dId}"]`).click();
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Дневная цель QA');
    await expect(page.getByTestId('goal-popover-add-subgoal')).toHaveCount(0);
    await expect(page.getByTestId('goal-popover-progress')).toContainText('нет данных');
    await page.keyboard.press('Escape');
    await expect(popover).toHaveCount(0);

    // назад к спирали; звёзды на карте остаются, клик по звезде A снова открывает поповер
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-star')).toHaveCount(3);
    await page.locator(`[data-testid="constellation-star"][data-goal-id="${aId}"]`).click();
    await expect(popover).toBeVisible();
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Цель прогресса QA');

    // редактирование из поповера открывает GoalFormDialog; после сохранения поповер и звезда обновляются
    await page.getByTestId('goal-popover-edit').click();
    const editForm = page.getByTestId('goal-form');
    await expect(editForm).toBeVisible();
    await expect(visibleDialog(page)).toBeVisible();
    await byLabel(editForm, 'Название', 'Название цели').fill('Цель прогресса QA (ред.)');
    await editForm.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(editForm).toBeHidden();
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Цель прогресса QA (ред.)');
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`)).toHaveAttribute(
      'aria-label',
      'Цель: Цель прогресса QA (ред.)',
    );
    await expect(page.getByTestId('goal-popover-progress')).toContainText('50%');
    await expect(page.getByTestId('goal-popover-description')).toHaveText('Синтетическое описание цели');
    const editedGoal = (await readStore(page, 'goals')).find((row) => row.id === aId);
    expect(editedGoal?.title).toBe('Цель прогресса QA (ред.)');

    // добавление подцели из поповера: parent=A (year) → горизонт quarter
    await page.getByTestId('goal-popover-add-subgoal').click();
    const nodeForm = page.getByTestId('node-goal-form');
    await expect(nodeForm).toBeVisible();
    await expect(page.getByTestId('node-goal-context')).toContainText('Цель прогресса QA (ред.)');
    await expect(page.getByTestId('node-goal-context')).toContainText('Квартал');
    await byLabel(nodeForm, 'Название').fill('Подцель из поповера QA');
    await nodeForm.getByRole('button', { name: 'Создать', exact: true }).click();
    await expect(nodeForm).toBeHidden();
    await expect.poll(async () => (await readStore(page, 'goals')).length).toBe(4);
    const allGoals = await readStore(page, 'goals');
    const sub = allGoals.find((row) => row.title === 'Подцель из поповера QA');
    expect(sub, 'подцель создана').toBeTruthy();
    const subId = String(sub!.id);
    expect(sub!.parentId).toBe(aId);
    expect(sub!.horizon).toBe('quarter');
    expect(sub!.sphereId).toBe(healthId);

    // поповер переключился на новую подцель; на карте 4 звезды и 4 ветки (root→A, root→C, root→D, A→sub)
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Подцель из поповера QA');
    await expect.poll(async () => (await hashParams(page)).goal).toBe(subId);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${subId}"]`)).toBeVisible();
    await expect(page.getByTestId('constellation-star')).toHaveCount(4);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(4);
    expect(await branchPairs(page, 'constellation-branch')).toEqual(
      [`${aId}->${subId}`, `root->${aId}`, `root->${cId}`, `root->${dId}`].sort(),
    );
    await expect(page.getByTestId('goal-branch')).toHaveCount(4);
    expect(await branchPairs(page, 'goal-branch')).toEqual(
      [`${aId}->${subId}`, `root->${aId}`, `root->${cId}`, `root->${dId}`].sort(),
    );
    await expectStarsInside(page, 5);
    await expectPopoverLayout(page);
    await expectNoHorizontalOverflow(page, 'popover after adding subgoal');
    await screenshot(page, testInfo, 'spiral-goal-popover-subgoal');

    // назад к спирали: новая звезда и ветка видны на карте
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-star')).toHaveCount(4);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(4);
    await expect(page.locator(`[data-testid="constellation-star"][data-goal-id="${subId}"]`)).toBeVisible();
    await expectMapStarsInside(page, 4);

    // reload с deep link на подцель: поповер и структура сохраняются
    await page.goto(`/#/galaxy?sphere=${healthId}&goal=${subId}`);
    await waitForAppReady(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('goal-popover')).toBeVisible();
    await expect(page.getByTestId('goal-popover-title')).toHaveText('Подцель из поповера QA');
    await expect(page.getByTestId('constellation-star')).toHaveCount(4);
    await expect(page.getByTestId('constellation-branch')).toHaveCount(4);
    await expectStarsInside(page, 5);
    expect(pageErrors, 'no page errors').toEqual([]);
  });
});
