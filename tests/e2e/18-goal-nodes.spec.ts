import { test, expect, type Locator, type Page } from '@playwright/test';
import {
  byLabel,
  constellation,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  hashParams,
  openApp,
  readStore,
  reloadApp,
  screenshot,
  wheelRoot,
} from './helpers';
import { ORIGINAL_CONSTELLATION_PATHS } from './fixtures/original-constellations';

async function expectStarsInside(page: Page, expectedStars: number): Promise<void> {
  // Один синхронный снимок DOM: контейнер и звёзды в одной системе координат
  // (страница может плавно прокручиваться к выбранной цели между отдельными замерами).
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
  expect(snapshot!.stars, 'star count inside galaxy').toHaveLength(expectedStars);
  for (const star of snapshot!.stars) {
    const label = `${star.tag}${star.goal ? ` (${star.goal})` : ''}`;
    expect(star.left, `${label} left inside galaxy`).toBeGreaterThanOrEqual(-6);
    expect(star.top, `${label} top inside galaxy`).toBeGreaterThanOrEqual(-6);
    expect(star.right, `${label} right inside galaxy`).toBeLessThanOrEqual(snapshot!.width + 6);
    expect(star.bottom, `${label} bottom inside galaxy`).toBeLessThanOrEqual(snapshot!.height + 6);
  }
}

async function expectBackdropBehindNodes(page: Page): Promise<void> {
  const backdrop = page.getByTestId('constellation-backdrop');
  await expect(backdrop).toHaveCount(1);
  await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
  const opacity = Number(await backdrop.getAttribute('opacity'));
  expect(opacity).toBeGreaterThan(0);
  expect(opacity).toBeLessThanOrEqual(0.35);
  const order = await page.evaluate(() => {
    const bg = document.querySelector('[data-testid="constellation-backdrop"]');
    const root = document.querySelector('[data-testid="constellation-root-star"]');
    const goals = Array.from(document.querySelectorAll('[data-testid="goal-star"]'));
    if (!bg || !root) return { beforeRoot: false, beforeGoals: false };
    const follows = (first: Node, second: Node) =>
      (first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    return { beforeRoot: follows(bg, root), beforeGoals: goals.every((goal) => follows(bg, goal)) };
  });
  expect(order.beforeRoot, 'backdrop рисуется до корневой звезды').toBe(true);
  expect(order.beforeGoals, 'backdrop рисуется до звёзд целей').toBe(true);
}

async function expectAddButtonsAccessibleNoOverlap(page: Page): Promise<void> {
  const buttons = page.locator('.spiral-node-actions button');
  const count = await buttons.count();
  expect(count).toBeGreaterThan(0);
  const boxes: Array<{ x: number; y: number; width: number; height: number; label: string }> = [];
  for (let index = 0; index < count; index += 1) {
    const button = buttons.nth(index);
    const box = await button.boundingBox();
    expect(box, `add button #${index} box`).not.toBeNull();
    expect(box!.width, `add button #${index} width >= 44`).toBeGreaterThanOrEqual(43.5);
    expect(box!.height, `add button #${index} height >= 44`).toBeGreaterThanOrEqual(43.5);
    expect(await button.evaluate((el) => el.tagName.toLowerCase())).toBe('button');
    boxes.push({ ...box!, label: (await button.getAttribute('aria-label')) ?? '' });
  }
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      const a = boxes[i];
      const b = boxes[j];
      const overlapW = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
      const overlapH = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
      const overlap = overlapW > 0.5 && overlapH > 0.5;
      expect(
        overlap,
        `add buttons overlap: "${a.label}" and "${b.label}" (${overlapW.toFixed(1)}x${overlapH.toFixed(1)})`,
      ).toBe(false);
    }
  }
}

async function zoomState(page: Page): Promise<{ scale: number; transform: string }> {
  const layer = page.locator('.spiral-zoom-layer');
  const scale = Number(await layer.getAttribute('data-zoom-scale'));
  const transform = await layer.evaluate((el) => (el as SVGElement).style.transform);
  return { scale, transform };
}

async function openNodeForm(page: Page, trigger: Locator): Promise<Locator> {
  await trigger.click();
  const form = page.getByTestId('goal-form');
  await expect(form).toBeVisible();
  return form;
}

async function submitNodeGoal(page: Page, title: string, description = ''): Promise<void> {
  const form = page.getByTestId('goal-form');
  await byLabel(form, 'Название').fill(title);
  if (description) await byLabel(form, 'Описание').fill(description);
  await form.getByRole('button', { name: /^Создать( цель)?$/ }).click();
  await expect(form).toBeHidden();
}

async function goalRows(page: Page): Promise<Array<Record<string, unknown>>> {
  return readStore(page, 'goals');
}

test.describe('v1.6–v1.8: узлы-цели из звёзд, backdrop созвездия, форма цели поверх созвездия', () => {
  test('зум: backdrop и кнопки «+»; root-add-goal открывает goal-form (пустое название → alert, Отмена/Escape), создаёт корневую цель quarter, зум/hash, reload без авто-формы', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);

    const spheres = await readStore(page, 'spheres');
    const healthId = String(spheres.find((row) => row.name === 'Здоровье')?.id ?? '');
    expect(healthId).not.toBe('');

    // выбираем созвездие «Здоровье» (пустая сфера): в центре только созвездие, без постоянной панели/popover
    await constellation(page, 'Здоровье').click();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel-open')).toBeVisible();
    await expect(page.getByTestId('constellation-system')).toBeVisible();
    await expect(page.getByTestId('goal-star')).toHaveCount(0);
    await expect(page.getByTestId('goal-branch')).toHaveCount(0);
    await expect(page.getByTestId('constellation-empty-hint')).toContainText('Поставить цель');
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);

    // backdrop: приглушённый оригинальный рисунок созвездия (pattern 0) на заднем плане
    await expectBackdropBehindNodes(page);
    const backdrop = page.getByTestId('constellation-backdrop');
    const backdropPath = backdrop.locator('path.constellation-path');
    await expect(backdropPath).toHaveCount(1);
    await expect(backdropPath).toHaveAttribute('d', ORIGINAL_CONSTELLATION_PATHS[0]);
    await expect(backdrop.locator('[data-testid="constellation-pattern"]')).toHaveAttribute('data-pattern-index', '0');

    // кнопка создания корневой цели: настоящая кнопка >=44px, клавиатурный фокус/Enter
    const rootAdd = page.getByTestId('root-add-goal');
    await expect(rootAdd).toBeVisible();
    await expect(rootAdd).toHaveAttribute('aria-label', 'Создать цель');
    expect(await rootAdd.evaluate((el) => el.tagName.toLowerCase())).toBe('button');
    const rootAddBox = await rootAdd.boundingBox();
    expect(rootAddBox!.width).toBeGreaterThanOrEqual(43.5);
    expect(rootAddBox!.height).toBeGreaterThanOrEqual(43.5);
    await expectAddButtonsAccessibleNoOverlap(page);
    const zoomBefore = await zoomState(page);
    await screenshot(page, testInfo, 'spiral-zoom-backdrop-empty');

    // клавиатура: Enter открывает полную форму цели goal-form в режиме создания
    await rootAdd.focus();
    await page.keyboard.press('Enter');
    const form = page.getByTestId('goal-form');
    await expect(form).toBeVisible();
    await expect(page.getByTestId('node-goal-form')).toHaveCount(0);
    await expect(page.getByTestId('goal-popover')).toHaveCount(0);
    await expect(byLabel(form, 'Название')).toHaveValue('');
    await expect(byLabel(form, 'Описание')).toHaveValue('');
    await expect(byLabel(form, 'Горизонт')).toHaveValue('quarter');
    await expect(byLabel(form, 'Родитель')).toHaveValue('');
    await expect(form.getByTestId('goal-form-progress')).toContainText('нет данных');
    await expect(form.getByRole('button', { name: 'Создать цель', exact: true })).toBeVisible();
    await expect(form.getByRole('button', { name: 'Отмена', exact: true })).toBeVisible();

    // валидация пустого названия: role=alert, цель не создана
    await form.getByRole('button', { name: 'Создать цель', exact: true }).click();
    const formAlert = form.locator('[role="alert"]');
    await expect(formAlert).toBeVisible();
    await expect(form).toBeVisible();
    expect((await goalRows(page)).length).toBe(0);

    // Escape закрывает без создания
    await page.keyboard.press('Escape');
    await expect(form).toBeHidden();
    expect((await goalRows(page)).length).toBe(0);

    // «Отмена» закрывает без создания
    await openNodeForm(page, rootAdd);
    await page.getByTestId('goal-form').getByRole('button', { name: 'Отмена', exact: true }).click();
    await expect(form).toBeHidden();
    expect((await goalRows(page)).length).toBe(0);

    // создаём корневую цель «Цель A QA» (горизонт quarter предзаполнен)
    await openNodeForm(page, rootAdd);
    await submitNodeGoal(page, 'Цель A QA', 'Описание цели A QA');

    // проверяем запись в IndexedDB: quarter, stages, parentId null, sphereId выбранной сферы
    await expect.poll(async () => (await goalRows(page)).length, { timeout: 10_000 }).toBe(1);
    const rows = await goalRows(page);
    const goalA = rows.find((row) => row.title === 'Цель A QA');
    expect(goalA, 'Цель A QA в IndexedDB').toBeTruthy();
    expect(goalA!.description).toBe('Описание цели A QA');
    expect(goalA!.sphereId).toBe(healthId);
    expect(goalA!.parentId).toBeNull();
    expect(goalA!.horizon).toBe('quarter');
    expect(goalA!.metricType).toBe('stages');
    expect(goalA!.stages).toEqual([]);
    expect(goalA!.status).toBe('active');
    expect(goalA!.baseline).toBeNull();
    expect(goalA!.target).toBeNull();
    expect(goalA!.startDate).toBeNull();
    expect(goalA!.targetDate).toBeNull();
    const aId = String(goalA!.id);

    // новая звезда + ветка root→A + hash goal=A + выбранная цель; форма закрыта
    const starA = page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`);
    await expect(page.getByTestId('goal-form')).toHaveCount(0);
    await expect(page.getByTestId('goal-star')).toHaveCount(1);
    await expect(starA).toBeVisible();
    await expect(starA).toHaveAttribute('aria-label', 'Цель: Цель A QA');
    await expect(starA).toHaveAttribute('role', 'button');
    await expect(starA).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('goal-branch')).toHaveCount(1);
    const branch = page.locator(`[data-testid="goal-branch"][data-to-id="${aId}"]`);
    await expect(branch).toHaveCount(1);
    await expect(branch).toHaveAttribute('data-from-id', 'root');
    await expect.poll(async () => (await hashParams(page)).goal).toBe(aId);
    expect((await hashParams(page)).sphere).toBe(healthId);

    // backdrop остаётся на заднем плане (до root и goal-star), зум пересчитан, все звёзды видны
    await expectBackdropBehindNodes(page);
    await expectStarsInside(page, 2);
    const zoomAfterA = await zoomState(page);
    expect(zoomAfterA.transform, 'зум меняется после добавления цели').not.toBe(zoomBefore.transform);
    await expectNoHorizontalOverflow(page, 'zoomed system with goal A');
    await screenshot(page, testInfo, 'spiral-zoom-created-goal');

    // reload deep link: звёзды/ветки/выбор/backdrop сохраняются, форма автоматически не открывается
    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('goal-form')).toHaveCount(0);
    await expect(page.getByTestId('goal-star')).toHaveCount(1);
    await expect(starA).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('goal-branch')).toHaveCount(1);
    await expect(branch).toHaveAttribute('data-from-id', 'root');
    await expectBackdropBehindNodes(page);
    await expectStarsInside(page, 2);
    await expect.poll(async () => (await hashParams(page)).goal).toBe(aId);
    await expect(page.getByTestId('root-add-goal')).toBeVisible();
    expect(pageErrors, 'no page errors').toEqual([]);
  });

  test('цепочка подцелей через goal-add-subgoal → goal-form: A(quarter)→B(month)→C(week)→D(day), ветки/горизонты/hash/зум, нет кнопки подцели для day, reload', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    await constellation(page, 'Здоровье').click();
    await expectBackdropBehindNodes(page);
    await expect(page.getByTestId('goal-popover')).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);

    const spheres = await readStore(page, 'spheres');
    const healthId = String(spheres.find((row) => row.name === 'Здоровье')?.id ?? '');
    const goalIdByTitle = async (title: string) => {
      const rows = await goalRows(page);
      return String(rows.find((row) => row.title === title)?.id ?? '');
    };

    // A: корневая цель (quarter) через root-add-goal → goal-form
    const rootAdd = page.getByTestId('root-add-goal');
    await openNodeForm(page, rootAdd);
    await submitNodeGoal(page, 'Цель A QA');
    await expect.poll(async () => (await goalRows(page)).length).toBe(1);
    const aId = await goalIdByTitle('Цель A QA');
    expect(aId).not.toBe('');
    const starA = page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`);
    await expect(starA).toBeVisible();
    await expect(page.getByTestId('goal-form')).toHaveCount(0);
    await expectBackdropBehindNodes(page);
    await expectStarsInside(page, 2);
    await expectAddButtonsAccessibleNoOverlap(page);

    const subButton = (goalId: string) => page.locator(`[data-testid="goal-add-subgoal"][data-goal-id="${goalId}"]`);
    // у A есть кнопка подцели (aria-label + 44px)
    await expect(subButton(aId)).toBeVisible();
    await expect(subButton(aId)).toHaveAttribute('aria-label', 'Создать подцель: Цель A QA');
    const subABox = await subButton(aId).boundingBox();
    expect(subABox!.width).toBeGreaterThanOrEqual(43.5);
    expect(subABox!.height).toBeGreaterThanOrEqual(43.5);

    // B: подцель A (month), открываем клавиатурой → goal-form с предзаполненными Родитель/Горизонт
    await subButton(aId).focus();
    await page.keyboard.press('Enter');
    const form = page.getByTestId('goal-form');
    await expect(form).toBeVisible();
    await expect(byLabel(form, 'Горизонт')).toHaveValue('month');
    await expect(byLabel(form, 'Родитель')).toHaveValue(aId);
    await expect(form.getByTestId('goal-form-progress')).toContainText('нет данных');
    await expect(form.getByRole('button', { name: 'Создать цель', exact: true })).toBeVisible();
    await submitNodeGoal(page, 'Подцель B QA', 'Описание B');
    await expect.poll(async () => (await goalRows(page)).length).toBe(2);
    const bId = await goalIdByTitle('Подцель B QA');
    expect(bId).not.toBe('');
    const bRow = (await goalRows(page)).find((row) => row.id === bId)!;
    expect(bRow.parentId).toBe(aId);
    expect(bRow.horizon).toBe('month');
    expect(bRow.sphereId).toBe(healthId);

    const starB = page.locator(`[data-testid="goal-star"][data-goal-id="${bId}"]`);
    await expect(page.getByTestId('goal-star')).toHaveCount(2);
    await expect(starB).toBeVisible();
    await expect(starB).toHaveAttribute('data-selected', 'true');
    const branchPairs = async () => {
      const pairs = await page.getByTestId('goal-branch').evaluateAll((els) =>
        els.map((el) => `${el.getAttribute('data-from-id')}->${el.getAttribute('data-to-id')}`),
      );
      return pairs.sort();
    };
    await expect(page.getByTestId('goal-branch')).toHaveCount(2);
    expect(await branchPairs()).toEqual([`${aId}->${bId}`, `root->${aId}`].sort());
    await expect.poll(async () => (await hashParams(page)).goal).toBe(bId);
    await expectBackdropBehindNodes(page);
    await expectStarsInside(page, 3);
    await expectAddButtonsAccessibleNoOverlap(page);
    const zoomAfterB = await zoomState(page);

    // C: подцель B (week)
    await expect(subButton(bId)).toHaveAttribute('aria-label', 'Создать подцель: Подцель B QA');
    await openNodeForm(page, subButton(bId));
    await expect(byLabel(form, 'Родитель')).toHaveValue(bId);
    await expect(byLabel(form, 'Горизонт')).toHaveValue('week');
    await submitNodeGoal(page, 'Подцель C QA');
    await expect.poll(async () => (await goalRows(page)).length).toBe(3);
    const cId = await goalIdByTitle('Подцель C QA');
    expect(cId).not.toBe('');
    const cRow = (await goalRows(page)).find((row) => row.id === cId)!;
    expect(cRow.parentId).toBe(bId);
    expect(cRow.horizon).toBe('week');
    await expect(page.getByTestId('goal-star')).toHaveCount(3);
    await expect(page.locator(`[data-testid="goal-star"][data-goal-id="${cId}"]`)).toBeVisible();
    await expect(page.getByTestId('goal-branch')).toHaveCount(3);
    expect(await branchPairs()).toEqual([`${aId}->${bId}`, `${bId}->${cId}`, `root->${aId}`].sort());
    await expect.poll(async () => (await hashParams(page)).goal).toBe(cId);
    await expectStarsInside(page, 4);
    const zoomAfterC = await zoomState(page);
    expect(zoomAfterC.transform, 'зум меняется после C').not.toBe(zoomAfterB.transform);
    await expectNoHorizontalOverflow(page, 'subgoal chain A-B-C');
    await screenshot(page, testInfo, 'spiral-zoom-subgoal-chain');

    // D: подцель C (day), затем кнопки подцели у D быть не должно
    await expect(subButton(cId)).toHaveAttribute('aria-label', 'Создать подцель: Подцель C QA');
    await openNodeForm(page, subButton(cId));
    await expect(byLabel(form, 'Родитель')).toHaveValue(cId);
    await expect(byLabel(form, 'Горизонт')).toHaveValue('day');
    await submitNodeGoal(page, 'Подцель D QA');
    await expect.poll(async () => (await goalRows(page)).length).toBe(4);
    const dId = await goalIdByTitle('Подцель D QA');
    expect(dId).not.toBe('');
    const dRow = (await goalRows(page)).find((row) => row.id === dId)!;
    expect(dRow.parentId).toBe(cId);
    expect(dRow.horizon).toBe('day');
    await expect(page.getByTestId('goal-star')).toHaveCount(4);
    const starD = page.locator(`[data-testid="goal-star"][data-goal-id="${dId}"]`);
    await expect(starD).toBeVisible();
    await expect(starD).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('goal-branch')).toHaveCount(4);
    expect(await branchPairs()).toEqual(
      [`${aId}->${bId}`, `${bId}->${cId}`, `${cId}->${dId}`, `root->${aId}`].sort(),
    );
    await expect.poll(async () => (await hashParams(page)).goal).toBe(dId);
    // для горизонта day подцель недоступна: кнопки нет; остальные 3 кнопки подцелей (A, B, C) + root-add-goal
    await expect(subButton(dId)).toHaveCount(0);
    await expect(page.getByTestId('goal-add-subgoal')).toHaveCount(3);
    await expect(rootAdd).toBeVisible();
    await expectAddButtonsAccessibleNoOverlap(page);
    await expectBackdropBehindNodes(page);
    await expectStarsInside(page, 5);
    const zoomAfterD = await zoomState(page);
    expect(zoomAfterD.transform, 'зум меняется после D').not.toBe(zoomAfterC.transform);
    expect(zoomAfterD.scale).toBeLessThanOrEqual(zoomAfterC.scale);
    await expectNoHorizontalOverflow(page, 'subgoal chain A-B-C-D');
    await screenshot(page, testInfo, 'spiral-zoom-day-chain');

    // reload: цепочка, ветки, выбор и backdrop на месте; форма не открывается; у D кнопки подцели нет
    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('goal-form')).toHaveCount(0);
    await expect(page.getByTestId('goal-star')).toHaveCount(4);
    await expect(page.getByTestId('goal-branch')).toHaveCount(4);
    expect(await branchPairs()).toEqual(
      [`${aId}->${bId}`, `${bId}->${cId}`, `${cId}->${dId}`, `root->${aId}`].sort(),
    );
    await expect(starD).toHaveAttribute('data-selected', 'true');
    await expect(subButton(dId)).toHaveCount(0);
    await expectBackdropBehindNodes(page);
    await expectStarsInside(page, 5);
    await expect.poll(async () => (await hashParams(page)).goal).toBe(dId);
    const persisted = await goalRows(page);
    expect(persisted).toHaveLength(4);
    expect(persisted.map((row) => row.horizon).sort()).toEqual(['day', 'month', 'quarter', 'week']);
    expect(pageErrors, 'no page errors').toEqual([]);
  });
});
