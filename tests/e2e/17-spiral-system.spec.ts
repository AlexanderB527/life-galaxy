import { test, expect, type Page } from '@playwright/test';
import {
  byLabel,
  constellation,
  createGoalInPanel,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  hashParams,
  openApp,
  openRoute,
  openSphereGoals,
  readStore,
  screenshot,
  wheelRoot,
} from './helpers';
import { ORIGINAL_CONSTELLATION_PATHS } from './fixtures/original-constellations';

async function expectSystemStarsInsideGalaxy(page: Page, expectedStars: number): Promise<void> {
  // Один синхронный снимок DOM (страница может плавно прокручиваться к выбранной цели).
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

test.describe('v1.5–v1.8: спиральная галактика — 6 сфер, созвездия на концах рукавов, звёздная система', () => {
  test('дизайн созвездий сохранён: оригинальные path 0–6 без изменений + совместимое 8-е созвездие (6 дефолтных узлов)', async ({ page }) => {
    await openApp(page);
    await expectNoFatalError(page);
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();

    // 6 стартовых сфер v1.5 (Здоровье, Карьера и финансы, Личностный рост, Отдых, Отношения, Семья)
    const spheres = await readStore(page, 'spheres');
    expect(spheres).toHaveLength(6);
    const sortedIndices = spheres.map((row) => Number(row.patternIndex)).sort((a, b) => a - b);
    expect(sortedIndices).toEqual([0, 2, 3, 5, 6, 7]);
    expect(ORIGINAL_CONSTELLATION_PATHS).toHaveLength(7);

    const rendered = new Map<string, { patternIndex: number; path: string }>();
    for (const sphere of spheres) {
      const name = String(sphere.name);
      const patternIndex = Number(sphere.patternIndex);
      const node = constellation(page, name);
      await expect(node, `созвездие ${name}`).toHaveAttribute('data-pattern-index', String(patternIndex));
      const patternGroup = node.locator(
        `[data-testid="constellation-pattern"][data-pattern-index="${patternIndex}"]`,
      );
      await expect(patternGroup, `constellation-pattern ${name}`).toHaveCount(1);
      const path = patternGroup.locator('path.constellation-path');
      await expect(path, `path of ${name}`).toHaveCount(1);
      const d = (await path.getAttribute('d')) ?? '';
      expect(d.length, `non-empty d for ${name}`).toBeGreaterThan(0);
      rendered.set(name, { patternIndex, path: d });
    }

    // patternIndex 0..6 — ровно оригинальные рисунки (без перерисовки)
    for (const [name, item] of rendered) {
      if (item.patternIndex >= 0 && item.patternIndex <= 6) {
        expect(item.path, `оригинальный path ${name} (pattern ${item.patternIndex})`).toBe(
          ORIGINAL_CONSTELLATION_PATHS[item.patternIndex],
        );
      }
    }
    const renderedPaths = [...rendered.values()].map((item) => item.path);
    // 8-я сфера (patternIndex 7) — отдельный совместимый рисунок, не копия первых семи
    const eighth = rendered.get('Семья');
    expect(eighth, 'сфера Семья').toBeTruthy();
    expect(eighth!.patternIndex).toBe(7);
    expect(ORIGINAL_CONSTELLATION_PATHS).not.toContain(eighth!.path);
    expect(new Set(renderedPaths).size, 'все 6 отрисованных созвездий уникальны').toBe(6);

    // спиральная основа: 6 контуров + 6 рукавов; нет старых секторов-пирогов и сайдбара
    expect(await page.getByTestId('spiral-arm').count()).toBe(6);
    expect(await page.getByTestId('spiral-galaxy').locator('path').count()).toBeGreaterThan(6);
    await expect(page.locator('[data-testid="wheel-segment"]')).toHaveCount(0);
    await expect(page.locator('main aside')).toHaveCount(0);
  });

  test('звёздная система: root-star + goal-star + ветки только parent-child, зум адаптируется, клик по звезде открывает форму цели, Back', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);
    const spiral = page.getByTestId('spiral-galaxy');
    await expect(spiral).toBeVisible();

    // пустая сфера: корень + подсказка «Поставить цель», без звёзд целей и веток; в центре только созвездие
    await constellation(page, 'Здоровье').click();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(page.getByTestId('goal-star')).toHaveCount(0);
    await expect(page.getByTestId('goal-branch')).toHaveCount(0);
    await expect(page.getByTestId('constellation-empty-hint')).toBeVisible();
    await expect(page.getByTestId('constellation-empty-hint')).toContainText('Поставить цель');
    await expect(page.getByTestId('sphere-panel-open')).toBeVisible();
    await expectNoHorizontalOverflow(page, 'empty constellation zoom');
    await page.goBack();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(page.getByTestId('sphere-back')).toHaveCount(0);
    await expect(spiral).toBeVisible();

    // создаём две цели верхнего уровня в сфере «Карьера и финансы» через оверлей «О сфере»
    const goalsPanel = await openSphereGoals(page, 'Карьера и финансы');
    await createGoalInPanel(page, goalsPanel, {
      title: 'Корень системы QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });
    await createGoalInPanel(page, goalsPanel, {
      title: 'Вторая цель QA',
      metric: 'numeric',
      direction: 'increase',
      baseline: 0,
      target: 100,
      horizon: 'Год',
    });

    const spheres = await readStore(page, 'spheres');
    const careerId = String(spheres.find((row) => row.name === 'Карьера и финансы')?.id ?? '');
    const readGoalId = async (title: string) => {
      const goals = await readStore(page, 'goals');
      return String(goals.find((row) => row.title === title)?.id ?? '');
    };
    const aId = await readGoalId('Корень системы QA');
    const cId = await readGoalId('Вторая цель QA');
    expect(careerId).not.toBe('');
    expect(aId).not.toBe('');
    expect(cId).not.toBe('');

    // чистая спираль → выбор созвездия → зум на систему (без постоянной панели)
    await openRoute(page, 'galaxy');
    await expect(spiral).toBeVisible();
    await constellation(page, 'Карьера и финансы').click();
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);

    const rootStar = page.getByTestId('constellation-root-star');
    await expect(rootStar).toBeVisible();
    await expect(page.getByTestId('constellation')).toHaveCount(1);
    await expect(page.getByTestId('spiral-arm')).toHaveCount(0);
    await expect(page.getByTestId('constellation-star')).toHaveCount(0);
    await expect(rootStar).toHaveAttribute('data-sphere-id', careerId);
    await expect(rootStar).toHaveAttribute('aria-label', 'Ядро созвездия: Карьера и финансы');

    const starA = page.locator(`[data-testid="goal-star"][data-goal-id="${aId}"]`);
    const starC = page.locator(`[data-testid="goal-star"][data-goal-id="${cId}"]`);
    await expect(page.getByTestId('goal-star')).toHaveCount(2);
    await expect(starA).toBeVisible();
    await expect(starC).toBeVisible();
    await expect(starA).toHaveAttribute('aria-label', 'Цель: Корень системы QA');
    await expect(starC).toHaveAttribute('aria-label', 'Цель: Вторая цель QA');
    await expect(starA).toHaveAttribute('role', 'button');
    await expect(starA).toHaveAttribute('data-selected', 'false');

    const branchPairs = async () => {
      const branches = await page.getByTestId('goal-branch').evaluateAll((els) =>
        els.map((el) => `${el.getAttribute('data-from-id')}->${el.getAttribute('data-to-id')}`),
      );
      return branches.sort();
    };
    // только реальные связи root→A, root→C; никаких фиктивных A↔C
    await expect(page.getByTestId('goal-branch')).toHaveCount(2);
    expect(await branchPairs()).toEqual([`root->${aId}`, `root->${cId}`].sort());
    await expectSystemStarsInsideGalaxy(page, 3);
    await expectNoHorizontalOverflow(page, 'zoomed constellation with two root goals');

    const zoomLayer = page.locator('.spiral-zoom-layer');
    const scaleBefore = await zoomLayer.getAttribute('data-zoom-scale');
    const transformBefore = await zoomLayer.evaluate((el) => (el as SVGElement).style.transform);
    expect(scaleBefore, 'zoom scale before child').toBeTruthy();
    expect(Number(scaleBefore)).toBeGreaterThan(0);
    expect(transformBefore).toContain('scale(');

    // добавляем дочернюю цель B (parent=A) через кнопку «+» у звезды A → форма создания goal-form
    const addSubButtonA = page.locator(`[data-testid="goal-add-subgoal"][data-goal-id="${aId}"]`);
    await expect(addSubButtonA).toBeVisible();
    await expect(addSubButtonA).toHaveAttribute('aria-label', 'Создать подцель: Корень системы QA');
    await addSubButtonA.click();
    const createForm = page.getByTestId('goal-form');
    await expect(createForm).toBeVisible();
    await expect(byLabel(createForm, 'Горизонт')).toHaveValue('quarter');
    await expect(byLabel(createForm, 'Родитель')).toHaveValue(aId);
    await expect(createForm.getByTestId('goal-form-progress')).toContainText('нет данных');
    await byLabel(createForm, 'Название').fill('Дочерняя цель QA');
    await createForm.getByRole('button', { name: /^Создать( цель)?$/ }).click();
    await expect(createForm).toBeHidden();
    const bId = await readGoalId('Дочерняя цель QA');
    expect(bId).not.toBe('');

    await expect(page.getByTestId('goal-star')).toHaveCount(3);
    const starB = page.locator(`[data-testid="goal-star"][data-goal-id="${bId}"]`);
    await expect(starB).toBeVisible();
    await expect(starB).toHaveAttribute('aria-label', 'Цель: Дочерняя цель QA');

    // ветки: root→A, root→C, A→B; никаких root→B или B→C
    await expect(page.getByTestId('goal-branch')).toHaveCount(3);
    expect(await branchPairs()).toEqual([`${aId}->${bId}`, `root->${aId}`, `root->${cId}`].sort());

    // зум/масштаб адаптировался под новую звезду, все звёзды в пределах галактики
    const scaleAfter = await zoomLayer.getAttribute('data-zoom-scale');
    const transformAfter = await zoomLayer.evaluate((el) => (el as SVGElement).style.transform);
    expect(scaleAfter, 'zoom scale after child').toBeTruthy();
    expect(transformAfter, 'zoom transform adapts when child goal added').not.toBe(transformBefore);
    expect(
      Number(scaleAfter),
      `scale should shrink to fit added child (before ${scaleBefore}, after ${scaleAfter})`,
    ).toBeLessThan(Number(scaleBefore));
    await expectSystemStarsInsideGalaxy(page, 4);
    await expectNoHorizontalOverflow(page, 'zoomed constellation with child goal');
    await screenshot(page, testInfo, 'spiral-zoomed-system');

    // клик по звезде цели B → deep link goal=<B>, выбор цели и модальная форма цели с прогрессом
    await starB.click();
    await expect.poll(async () => (await hashParams(page)).goal).toBe(bId);
    expect((await hashParams(page)).sphere).toBe(careerId);
    await expect(starB).toHaveAttribute('data-selected', 'true');
    await expect(starB).toHaveAttribute('aria-pressed', 'true');
    const editForm = page.getByTestId('goal-form');
    await expect(editForm).toBeVisible();
    await expect(byLabel(editForm, 'Название')).toHaveValue('Дочерняя цель QA');
    await expect(editForm.getByTestId('goal-form-progress')).toContainText('нет данных');
    await expect(editForm.getByRole('button', { name: 'Сохранить', exact: true })).toBeVisible();
    await expect(editForm.getByRole('button', { name: 'Отмена', exact: true })).toBeVisible();
    await screenshot(page, testInfo, 'spiral-goal-form-edit');

    // Escape закрывает форму без изменений; Back убирает выбранную цель, оставляя созвездие
    await page.keyboard.press('Escape');
    await expect(editForm).toBeHidden();
    await page.goBack();
    await expect.poll(async () => (await hashParams(page)).goal).toBeUndefined();
    expect((await hashParams(page)).sphere).toBe(careerId);
    await expect(starB).toHaveAttribute('data-selected', 'false');
    await expect(page.getByTestId('constellation-root-star')).toBeVisible();
    await expect(spiral).toBeVisible();
    await expect(page.getByTestId('goal-form')).toHaveCount(0);
  });
});
