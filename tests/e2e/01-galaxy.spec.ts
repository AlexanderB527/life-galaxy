import { test, expect } from '@playwright/test';
import {
  confirmDelete,
  createSphere,
  ensureSphereListVisible,
  expectHeading,
  expectNoFatalError,
  expectNoHorizontalOverflow,
  openApp,
  openSphere,
  readStore,
  reloadApp,
  screenshot,
  sphereListItem,
  visibleDialog,
  wheelRoot,
  wheelSegment,
} from './helpers';

const SEED_SPHERES = [
  { name: 'Здоровье', description: 'Энергия, самочувствие, оздоровление', color: '#1FAF5B' },
  { name: 'Финансы', description: 'Доходы, расходы, активы, пассивы и т.д.', color: '#6A2C91' },
  { name: 'Карьера', description: 'Навыки, место работы, карьерный рост', color: '#F51B23' },
  {
    name: 'Личностный рост',
    description: 'Личностное развитие, реализация потенциала',
    color: '#8FD94F',
  },
  { name: 'Духовность', description: 'Душевное состояние, эмоции и пр.', color: '#35B6F2' },
  {
    name: 'Отдых',
    description: 'Хобби, путешествия, чтение книг, развлечения, сон',
    color: '#CBC3A4',
  },
  { name: 'Отношения', description: 'Отношения с партнёром', color: '#B0127A' },
  { name: 'Семья', description: 'Дети, родители, родственники, близкие друзья', color: '#F2E735' },
];

const SEED_NAMES = SEED_SPHERES.map((seed) => seed.name);

test.describe('AC1 (v1.3): колесо сфер, пустой профиль, навигация', () => {
  test('колесо по умолчанию: 8 сфер с подписями, без сайдбара, выбор сектора клавиатурой/тапом, возврат', async ({ page }, testInfo) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

    await openApp(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Галактика');

    // сохранённые стартовые сферы: 8 названий/описаний/цветов по образцу
    const stored = await readStore(page, 'spheres');
    expect(stored).toHaveLength(8);
    for (const seed of SEED_SPHERES) {
      const row = stored.find((item) => item.name === seed.name);
      expect(row, `stored sphere ${seed.name}`).toBeTruthy();
      expect(row!.description, `description ${seed.name}`).toBe(seed.description);
      expect(String(row!.color).toLowerCase(), `color ${seed.name}`).toBe(seed.color.toLowerCase());
      expect(row!.archived).toBe(false);
    }

    // колесо — центральный элемент; бокового списка/aside нет
    const wheel = wheelRoot(page);
    await expect(wheel).toBeVisible();
    await expect(page.locator('main aside')).toHaveCount(0);
    await expect(page.getByTestId('sphere-list')).toBeHidden();

    const segments = page.getByTestId('wheel-segment');
    await expect(segments).toHaveCount(8);
    const labels = await segments.evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')));
    expect(labels, 'порядок секторов по часовой стрелке от верха').toEqual(
      SEED_NAMES.map((name) => `Сфера: ${name}`),
    );
    for (const seed of SEED_SPHERES) {
      const segment = wheelSegment(page, seed.name);
      await expect(segment, `сектор ${seed.name}`).toBeVisible();
      await expect(segment).toHaveAttribute('data-sphere-id', /.+/);
      await expect(segment).toHaveAttribute('aria-pressed', 'false');
      await expect(wheel).toContainText(seed.name);
    }
    // подписи-описания (callout-боксы) видны вокруг колеса на обеих ширинах, без наложения/overflow
    for (const seed of SEED_SPHERES) {
      const callout = page.getByTestId('wheel-callout').filter({ hasText: seed.description });
      await expect(callout.first(), `callout ${seed.name}`).toBeVisible();
    }
    await expectNoHorizontalOverflow(page, 'wheel');
    await screenshot(page, testInfo, 'wheel-default');

    // переключатель видов: «Список» — отдельный полноэкранный вид, не сайдбар
    const listToggle = page.getByRole('button', { name: 'Список', exact: true });
    await expect(listToggle).toBeVisible();
    await listToggle.click();
    const list = page.getByTestId('sphere-list');
    await expect(list).toBeVisible();
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(8);
    for (const name of SEED_NAMES) {
      await expect(sphereListItem(page, name).first(), `sphere ${name} in list`).toBeVisible();
    }
    await expect(page.locator('main aside')).toHaveCount(0);
    await expectNoHorizontalOverflow(page, 'sphere list view');
    await screenshot(page, testInfo, 'wheel-list-view');

    // возврат к колесу
    await page.getByRole('button', { name: 'Колесо', exact: true }).click();
    await expect(wheel).toBeVisible();
    await expect(page.getByTestId('sphere-list')).toBeHidden();

    // выбор сектора клавиатурой
    const health = wheelSegment(page, 'Здоровье');
    await health.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByTestId('sphere-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Здоровье');
    await expect(health).toHaveAttribute('aria-pressed', 'true');
    await expect(wheel, 'колесо остаётся видимым при открытой панели').toBeVisible();
    await expect(page.locator('main aside')).toHaveCount(0);
    for (const tab of ['Цели', 'Задачи', 'Итоги', 'Заметки']) {
      await expect(panel.getByRole('tab', { name: tab, exact: true })).toBeVisible();
    }
    await expectNoHorizontalOverflow(page, 'wheel with panel');
    await screenshot(page, testInfo, 'wheel-selected-panel');

    // возврат к колесу
    await page.getByTestId('sphere-back').click();
    await expect(panel).toBeHidden();
    await expect(wheel).toBeVisible();
    await expect(health).toHaveAttribute('aria-pressed', 'false');

    // выбор тапом/кликом другого сектора
    const career = wheelSegment(page, 'Карьера');
    await career.click();
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Карьера');
    await expect(career).toHaveAttribute('aria-pressed', 'true');
    expect(pageErrors, 'no page errors on wheel').toEqual([]);
  });

  test('создание сферы, архивирование/восстановление через список, удаление с подтверждением, reload', async ({ page }) => {
    const name = 'Синтетическая сфера QA';
    await openApp(page);
    await expectNoFatalError(page);
    await expect(wheelRoot(page)).toBeVisible();

    // создание сферы из вида по умолчанию (колесо)
    await createSphere(page, name, 'Синтетическое описание QA');
    await expect(page.getByTestId('wheel-segment')).toHaveCount(9);
    await expect(wheelSegment(page, name)).toBeVisible();

    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('wheel-segment')).toHaveCount(9);
    await expect(wheelSegment(page, name)).toBeVisible();

    // список (отдельный вид) для архивирования
    await ensureSphereListVisible(page);
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(9);
    await expect(sphereListItem(page, name).first()).toBeVisible();

    // архивирование через панель сферы
    let panel = await openSphere(page, name);
    await panel.getByRole('button', { name: 'Архивировать', exact: true }).click();
    if (await panel.isVisible().catch(() => false)) {
      await page.getByTestId('sphere-back').click();
    }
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
    panel = page.getByTestId('sphere-panel');
    await expect(panel).toBeVisible();
    await panel.getByRole('button', { name: 'Восстановить', exact: true }).click();
    if (await panel.isVisible().catch(() => false)) {
      await page.getByTestId('sphere-back').click();
    }
    if ((await archivedToggle.getAttribute('aria-pressed')) === 'true') {
      await archivedToggle.click();
    }
    await ensureSphereListVisible(page);
    await expect(
      page.locator('[data-testid="sphere-list-item"][data-archived="false"]:visible').filter({ hasText: name }).first(),
    ).toBeVisible();

    // колесо снова показывает 9 активных сфер
    await page.getByRole('button', { name: 'Колесо', exact: true }).click();
    await expect(page.getByTestId('wheel-segment')).toHaveCount(9);

    // удаление сферы с предупреждением о связанных данных
    await ensureSphereListVisible(page);
    panel = await openSphere(page, name);
    await panel.getByRole('button', { name: 'Удалить', exact: true }).click();
    const dialog = visibleDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/цел|задач|измерен/i);
    await confirmDelete(page);
    await ensureSphereListVisible(page);
    await expect(sphereListItem(page, name)).toHaveCount(0);
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(8);

    await reloadApp(page);
    await expectNoFatalError(page);
    await expect(wheelRoot(page)).toBeVisible();
    await expect(page.getByTestId('wheel-segment')).toHaveCount(8);
    await expect(wheelSegment(page, name)).toHaveCount(0);
  });
});
