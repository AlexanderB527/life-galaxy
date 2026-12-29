import { test, expect } from '@playwright/test';
import {
  closeSphereOverlay,
  confirmDelete,
  constellation,
  createSphere,
  ensureSphereListVisible,
  expectHeading,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  hashParams,
  openApp,
  openSphere,
  readStore,
  reloadApp,
  screenshot,
  sphereListItem,
  visibleDialog,
  wheelRoot,
} from './helpers';

const SEED_SPHERES = [
  { name: 'Здоровье', description: 'Энергия, самочувствие, оздоровление', color: '#1FAF5B' },
  {
    name: 'Карьера и финансы',
    description: 'Навыки, место работы, карьерный рост, доходы, расходы, активы, пассивы',
    color: '#F51B23',
  },
  {
    name: 'Личностный рост',
    description: 'Личностное развитие, реализация потенциала',
    color: '#8FD94F',
  },
  {
    name: 'Отдых',
    description: 'Хобби, путешествия, чтение книг, развлечения, сон',
    color: '#CBC3A4',
  },
  { name: 'Отношения', description: 'Отношения с партнёром', color: '#B0127A' },
  { name: 'Семья', description: 'Дети, родители, родственники, близкие друзья', color: '#F2E735' },
];

const SEED_NAMES = SEED_SPHERES.map((seed) => seed.name);

test.describe('AC1 (v1.4): спиральная галактика и созвездия', () => {
  test('галактика по умолчанию: 6 созвездий на концах рукавов, описания, без сайдбара, выбор клавиатурой/кликом, зум и возврат', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Галактика');

    // сохранённые стартовые сферы (v1.5): 6 названий/описаний/цветов по образцу
    const stored = await readStore(page, 'spheres');
    expect(stored).toHaveLength(6);
    for (const seed of SEED_SPHERES) {
      const row = stored.find((item) => item.name === seed.name);
      expect(row, `stored sphere ${seed.name}`).toBeTruthy();
      expect(row!.description, `description ${seed.name}`).toBe(seed.description);
      expect(String(row!.color).toLowerCase(), `color ${seed.name}`).toBe(seed.color.toLowerCase());
      expect(row!.archived).toBe(false);
    }
    const sphereIdByName = new Map(stored.map((row) => [String(row.name), String(row.id)]));

    // вид по умолчанию — «Галактика» (спираль), без старого колеса-пирога и без сайдбара
    await expect(wheelRoot(page)).toBeVisible();
    const spiral = page.getByTestId('spiral-galaxy');
    await expect(spiral).toBeVisible();
    await expect(page.locator('[data-testid="wheel-segment"]')).toHaveCount(0);
    await expect(page.locator('main aside')).toHaveCount(0);
    await expect(page.getByTestId('sphere-list')).toBeHidden();
    const galaxyToggle = page.getByRole('button', { name: 'Галактика', exact: true });
    const listToggle = page.getByRole('button', { name: 'Список', exact: true });
    await expect(galaxyToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(listToggle).toHaveAttribute('aria-pressed', 'false');

    // 6 созвездий на концах рукавов: порядок, атрибуты, различные позиции (не пирог)
    const constellations = page.getByTestId('constellation');
    await expect(constellations).toHaveCount(6);
    const labels = await constellations.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    expect(labels, 'порядок созвездий по часовой стрелке от верха').toEqual(
      SEED_NAMES.map((name) => `Сфера: ${name}`),
    );
    const transforms = await constellations.evaluateAll((els) =>
      els.map((el) => el.getAttribute('transform') ?? ''),
    );
    expect(new Set(transforms).size, 'у каждого созвездия своя позиция на спирали').toBe(6);
    // на спирали есть рукава (дополнительные path помимо контуров созвездий)
    expect(await spiral.locator('path').count()).toBeGreaterThan(6);

    // v1.5: по одному спиральному рукаву на каждую сферу; конец рукава = центр узла-созвездия
    const arms = page.getByTestId('spiral-arm');
    await expect(arms).toHaveCount(6);
    const nodeInfo = await constellations.evaluateAll((els) =>
      els.map((el) => ({
        id: el.getAttribute('data-sphere-id') ?? '',
        x: Number(el.getAttribute('data-x')),
        y: Number(el.getAttribute('data-y')),
      })),
    );
    for (const node of nodeInfo) {
      expect(Number.isFinite(node.x) && Number.isFinite(node.y), `node coords ${node.id}`).toBe(true);
      const arm = page.locator(`[data-testid="spiral-arm"][data-sphere-id="${node.id}"]`);
      await expect(arm, `рукав для ${node.id}`).toHaveCount(1);
      const d = (await arm.getAttribute('d')) ?? '';
      const coords = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
      expect(coords.length, 'path рукава содержит координаты').toBeGreaterThanOrEqual(4);
      const endX = coords[coords.length - 2];
      const endY = coords[coords.length - 1];
      expect(endX, `конец рукава X == центр узла (${node.id})`).toBeCloseTo(node.x, 2);
      expect(endY, `конец рукава Y == центр узла (${node.id})`).toBeCloseTo(node.y, 2);
      await expect(arm).toHaveAttribute('data-x', node.x.toFixed(2));
      await expect(arm).toHaveAttribute('data-y', node.y.toFixed(2));
    }
    // узлы распределены равномерно по кругу радиуса 215 вокруг центра (360, 330), старт сверху
    nodeInfo.forEach((node, index) => {
      const dx = node.x - 360;
      const dy = node.y - 330;
      expect(Math.hypot(dx, dy), `радиус узла ${index}`).toBeCloseTo(215, 0);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const expected = -90 + (360 / nodeInfo.length) * index;
      let diff = angle - expected;
      diff = ((diff + 540) % 360) - 180;
      expect(Math.abs(diff), `угол узла ${index} (${node.id})`).toBeLessThan(1.5);
    });

    for (const seed of SEED_SPHERES) {
      const node = constellation(page, seed.name);
      await expect(node, `созвездие ${seed.name}`).toBeVisible();
      await expect(node).toHaveAttribute('data-sphere-id', sphereIdByName.get(seed.name)!);
      await expect(node).toHaveAttribute('aria-pressed', 'false');
      await expect(node).toHaveAttribute('role', 'button');
      await expect(node).toHaveAttribute('aria-label', `Сфера: ${seed.name}`);
    }
    // подписи названий у невыбранных созвездий
    const nodeLabels = await page.getByTestId('constellation-label').allTextContents();
    expect(nodeLabels.map((text) => text.trim())).toEqual(SEED_NAMES);

    // v1.6: карточек-описаний сфер нет; описания доступны через aria-description/title узлов и панель сферы
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);
    for (const seed of SEED_SPHERES) {
      const node = constellation(page, seed.name);
      await expect(node, `aria-description ${seed.name}`).toHaveAttribute('aria-description', seed.description);
      await expect(node.locator('title'), `title ${seed.name}`).toContainText(seed.description);
    }
    await expectNoHorizontalOverflow(page, 'spiral galaxy');
    await screenshot(page, testInfo, 'spiral-default');

    // переключатель видов: «Список» — отдельный полноэкранный вид, не сайдбар; спираль скрыта
    await listToggle.click();
    await expect(listToggle).toHaveAttribute('aria-pressed', 'true');
    await expect(galaxyToggle).toHaveAttribute('aria-pressed', 'false');
    const list = page.getByTestId('sphere-list');
    await expect(list).toBeVisible();
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(6);
    for (const name of SEED_NAMES) {
      await expect(sphereListItem(page, name).first(), `sphere ${name} in list`).toBeVisible();
    }
    await expect(spiral).toBeHidden();
    await expect(page.locator('main aside')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'sphere list view');
    await screenshot(page, testInfo, 'spiral-list-view');

    // возврат к спирали
    await galaxyToggle.click();
    await expect(spiral).toBeVisible();
    await expect(page.getByTestId('sphere-list')).toBeHidden();

    // выбор созвездия клавиатурой → зум на систему, корневая звезда + пустая подсказка.
    // v1.8: в центре только созвездие; постоянной панели/карточек целей нет.
    const health = constellation(page, 'Здоровье');
    await health.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(health).toHaveAttribute('aria-pressed', 'true');
    await expect(spiral, 'спираль/созвездие остаются в DOM при зуме').toBeVisible();
    expect((await hashParams(page)).sphere).toBe(sphereIdByName.get('Здоровье')!);
    // компактный тулбар у карты: назад, поставить задачу, «О сфере»
    const toolbar = page.getByRole('group', { name: 'Действия со сферой Здоровье' });
    await expect(toolbar).toBeVisible();
    await expect(page.getByTestId('sphere-back')).toBeVisible();
    await expect(page.getByTestId('wheel-task-add')).toContainText('Поставить задачу');
    await expect(page.getByTestId('sphere-panel-open')).toContainText('О сфере');
    const rootStar = page.getByTestId('constellation-root-star');
    await expect(rootStar).toBeVisible();
    await expect(rootStar).toHaveAttribute('data-sphere-id', sphereIdByName.get('Здоровье')!);
    await expect(rootStar).toHaveAttribute('aria-label', 'Ядро созвездия: Здоровье');
    await expect(page.getByTestId('goal-star')).toHaveCount(0);
    await expect(page.getByTestId('goal-branch')).toHaveCount(0);
    await expect(page.getByTestId('constellation-empty-hint')).toBeVisible();
    await expect(page.getByTestId('constellation-empty-hint')).toContainText('Поставить цель');
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);
    // v1.6: рисунок созвездия уходит на задний план (faded backdrop), узлы поверх
    const backdrop = page.getByTestId('constellation-backdrop');
    await expect(backdrop).toHaveCount(1);
    await expect(backdrop).toHaveAttribute('aria-hidden', 'true');
    const backdropOpacity = Number(await backdrop.getAttribute('opacity'));
    expect(backdropOpacity).toBeGreaterThan(0);
    expect(backdropOpacity).toBeLessThanOrEqual(0.35);
    const backdropOrder = await page.evaluate(() => {
      const bg = document.querySelector('[data-testid="constellation-backdrop"]');
      const root = document.querySelector('[data-testid="constellation-root-star"]');
      if (!bg || !root) return false;
      return (bg.compareDocumentPosition(root) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    });
    expect(backdropOrder, 'backdrop рисуется до звёзд системы').toBe(true);
    await expectNoHorizontalOverflow(page, 'zoomed constellation full width');
    await screenshot(page, testInfo, 'spiral-zoomed-empty');

    // «О сфере» открывает модальный оверлей с панелью сферы (вкладки/описание/действия)
    await page.getByTestId('sphere-panel-open').click();
    const overlay = page.getByTestId('sphere-overlay');
    await expect(overlay).toBeVisible();
    const panel = overlay.getByTestId('sphere-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Здоровье');
    await expect(panel).toContainText('Энергия, самочувствие, оздоровление');
    for (const tab of ['Цели', 'Задачи', 'Итоги', 'Заметки']) {
      await expect(panel.getByRole('tab', { name: tab, exact: true })).toBeVisible();
    }
    for (const action of ['Поставить задачу', 'Редактировать', 'Архивировать', 'Скопировать ссылку', 'Удалить']) {
      await expect(overlay.getByRole('button', { name: action, exact: true }).first()).toBeVisible();
    }
    await expect(overlay).toHaveAttribute('role', 'dialog');
    await expectNoHorizontalOverflow(page, 'sphere overlay');
    await screenshot(page, testInfo, 'spiral-sphere-overlay');
    await page.getByTestId('sphere-overlay-close').click();
    await expect(overlay).toHaveCount(0);
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);

    // browser Back из созвездия → спираль (звёзды, backdrop и тулбар скрыты)
    await page.goBack();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(page.getByTestId('constellation-empty-hint')).toHaveCount(0);
    await expect(page.getByTestId('constellation-backdrop')).toHaveCount(0);
    await expect(page.getByTestId('sphere-back')).toHaveCount(0);
    await expect(spiral).toBeVisible();
    await expect(page.getByTestId('constellation')).toHaveCount(6);
    await expect(page.getByTestId('spiral-arm')).toHaveCount(6);
    await expect(health).toHaveAttribute('aria-pressed', 'false');
    expect((await hashParams(page)).sphere).toBeUndefined();

    // Forward → созвездие снова выбрано (с backdrop, без авто-открытия оверлея)
    await page.goForward();
    await expect(rootStar).toBeVisible();
    await expect(page.getByTestId('constellation-backdrop')).toHaveCount(1);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(health).toHaveAttribute('aria-pressed', 'true');

    // возврат кнопкой «← Галактика» (sphere-back) и выбор кликом другого созвездия
    await page.getByTestId('sphere-back').click();
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(spiral).toBeVisible();
    await constellation(page, 'Карьера и финансы').click();
    await expect(page.getByTestId('constellation-root-star')).toHaveAttribute(
      'data-sphere-id',
      sphereIdByName.get('Карьера и финансы')!,
    );
    await expect(page.getByTestId('sphere-panel')).toHaveCount(0);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await expect(constellation(page, 'Карьера и финансы')).toHaveAttribute('aria-pressed', 'true');
    expect(pageErrors, 'no page errors on spiral galaxy').toEqual([]);
  });

  test('создание сферы, архивирование/восстановление через список, удаление с подтверждением, reload', async ({ page }) => {
    const name = 'Синтетическая сфера QA';
    await openApp(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();

    // создание сферы из вида по умолчанию (спираль) → 7 созвездий и 7 рукавов
    await createSphere(page, name, 'Синтетическое описание QA');
    await expect(page.getByTestId('constellation')).toHaveCount(7);
    await expect(page.getByTestId('spiral-arm')).toHaveCount(7);
    await expect(constellation(page, name)).toBeVisible();
    await expect(page.getByTestId('sphere-callout')).toHaveCount(0);
    await expect(page.getByTestId('wheel-callout')).toHaveCount(0);
    const storedAll = await readStore(page, 'spheres');
    const newSphereId = String(storedAll.find((row) => row.name === name)?.id ?? '');
    expect(newSphereId).not.toBe('');
    await expect(page.locator(`[data-testid="spiral-arm"][data-sphere-id="${newSphereId}"]`)).toHaveCount(1);
    const newNode = constellation(page, name);
    const newArm = page.locator(`[data-testid="spiral-arm"][data-sphere-id="${newSphereId}"]`);
    const newArmCoords = ((await newArm.getAttribute('d')) ?? '').match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
    expect(newArmCoords[newArmCoords.length - 2]).toBeCloseTo(Number(await newNode.getAttribute('data-x')), 2);
    expect(newArmCoords[newArmCoords.length - 1]).toBeCloseTo(Number(await newNode.getAttribute('data-y')), 2);

    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('constellation')).toHaveCount(7);
    await expect(page.getByTestId('spiral-arm')).toHaveCount(7);
    await expect(constellation(page, name)).toBeVisible();

    // список (отдельный вид) для архивирования
    await ensureSphereListVisible(page);
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(7);
    await expect(sphereListItem(page, name).first()).toBeVisible();

    // архивирование через панель сферы в оверлее «О сфере»
    let panel = await openSphere(page, name);
    await panel.getByRole('button', { name: 'Архивировать', exact: true }).click();
    await closeSphereOverlay(page);
    await page.getByTestId('sphere-back').click();
    await ensureSphereListVisible(page);
    const archivedToggle = page.getByTestId('sphere-archived-toggle');
    await expect(archivedToggle).toBeVisible();
    await expect(
      page.locator('[data-testid="sphere-list-item"][data-archived="false"]:visible').filter({ hasText: name }),
    ).toHaveCount(0);
    await archivedToggle.click();
    const archivedItem = page
      .locator('[data-testid="sphere-list-item"][data-archived="true"]:visible')
      .filter({ hasText: name });
    await expect(archivedItem.first()).toBeVisible();
    await archivedItem.first().click();
    await expect(page.getByTestId('sphere-back')).toBeVisible();
    panel = await (async () => {
      await page.getByTestId('sphere-panel-open').click();
      const overlay = page.getByTestId('sphere-overlay');
      await expect(overlay).toBeVisible();
      return overlay.getByTestId('sphere-panel');
    })();
    await expect(panel).toBeVisible();
    await expect(panel.getByRole('button', { name: 'Восстановить', exact: true })).toBeVisible();
    await panel.getByRole('button', { name: 'Восстановить', exact: true }).click();
    await closeSphereOverlay(page);
    await page.getByTestId('sphere-back').click();
    if ((await archivedToggle.getAttribute('aria-pressed')) === 'true') {
      await archivedToggle.click();
    }
    await ensureSphereListVisible(page);
    await expect(
      page.locator('[data-testid="sphere-list-item"][data-archived="false"]:visible').filter({ hasText: name }).first(),
    ).toBeVisible();

    // спираль снова показывает 7 активных созвездий и рукавов
    await page.getByRole('button', { name: 'Галактика', exact: true }).click();
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('constellation')).toHaveCount(7);
    await expect(page.getByTestId('spiral-arm')).toHaveCount(7);
    await expect(page.getByTestId('constellation-root-star')).toHaveCount(0);
    await expect(constellation(page, name)).toBeVisible();

    // удаление сферы с предупреждением о связанных данных
    await ensureSphereListVisible(page);
    panel = await openSphere(page, name);
    await panel.getByRole('button', { name: 'Удалить', exact: true }).click();
    const dialog = visibleDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/цел|задач|измерен/i);
    await confirmDelete(page);
    await expect(page.getByTestId('sphere-overlay')).toHaveCount(0);
    await ensureSphereListVisible(page);
    await expect(sphereListItem(page, name)).toHaveCount(0);
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(6);

    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(page.getByTestId('spiral-galaxy')).toBeVisible();
    await expect(page.getByTestId('constellation')).toHaveCount(6);
    await expect(page.getByTestId('spiral-arm')).toHaveCount(6);
    await expect(constellation(page, name)).toHaveCount(0);
  });
});
