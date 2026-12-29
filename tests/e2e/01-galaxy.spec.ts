import { test, expect } from '@playwright/test';
import {
  confirmDelete,
  createSphere,
  ensureSphereListVisible,
  expectHeading,
  expectNoFatalError,
  openApp,
  openSphere,
  reloadApp,
  screenshot,
  sphereListItem,
  visibleDialog,
} from './helpers';

const SEED_SPHERES = ['Карьера', 'Здоровье', 'Финансы', 'Английский', 'Отношения', 'Досуг', 'Гармония'];

test.describe('AC1: пустой профиль, сферы, навигация по галактике', () => {
  test('7 стартовых сфер: карта, список, выбор клавиатурой, возврат', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);
    await expectHeading(page, 'Галактика');

    const map = page.getByTestId('galaxy-map');
    await expect(map).toBeVisible();
    await ensureSphereListVisible(page);
    const items = page.locator('[data-testid="sphere-list-item"]:visible');
    await expect(items).toHaveCount(7);
    for (const name of SEED_SPHERES) {
      await expect(sphereListItem(page, name).first(), `sphere ${name} in list`).toBeVisible();
    }

    // map nodes are reachable as buttons and carry the sphere name
    await expect(map.getByRole('button', { name: /Карьера/ }).first()).toBeVisible();
    await screenshot(page, testInfo, 'galaxy-empty-profile');

    // keyboard selection from the map
    await ensureSphereListVisible(page);
    const mapNode = map.getByRole('button', { name: /Здоровье/ }).first();
    await mapNode.focus();
    await page.keyboard.press('Enter');
    const panel = page.getByTestId('sphere-panel');
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Здоровье');
    await expect(panel.getByRole('tab', { name: 'Цели', exact: true })).toBeVisible();
    await expect(panel.getByRole('tab', { name: 'Задачи', exact: true })).toBeVisible();
    await expect(panel.getByRole('tab', { name: 'Итоги', exact: true })).toBeVisible();
    await expect(panel.getByRole('tab', { name: 'Заметки', exact: true })).toBeVisible();

    // back to galaxy
    const back = page.getByTestId('sphere-back');
    await expect(back).toBeVisible();
    await back.click();
    await expect(panel).toBeHidden();
    await expect(map).toBeVisible();
    await ensureSphereListVisible(page);
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(7);

    // tap/click selection via the list
    await sphereListItem(page, 'Карьера').first().click();
    await expect(panel).toBeVisible();
    await expect(panel).toContainText('Карьера');
    await screenshot(page, testInfo, 'galaxy-sphere-panel');
  });

  test('создание сферы, архивирование/восстановление, удаление с подтверждением, reload', async ({ page }) => {
    const name = 'Синтетическая сфера QA';
    await openApp(page);
    await expectNoFatalError(page);
    await ensureSphereListVisible(page);

    await createSphere(page, name, 'Синтетическое описание QA');
    await expect(sphereListItem(page, name).first()).toBeVisible();
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(8);

    await reloadApp(page);
    await expectNoFatalError(page);
    await ensureSphereListVisible(page);
    await expect(sphereListItem(page, name).first()).toBeVisible();

    // archive: hidden from active list, shown via archived toggle, restorable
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

    // delete with cascade warning
    panel = await openSphere(page, name);
    await panel.getByRole('button', { name: 'Удалить', exact: true }).click();
    const dialog = visibleDialog(page);
    await expect(dialog).toBeVisible();
    await expect(dialog).toContainText(/цел|задач|измерен/i);
    await confirmDelete(page);
    await ensureSphereListVisible(page);
    await expect(sphereListItem(page, name)).toHaveCount(0);
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(7);

    await reloadApp(page);
    await expectNoFatalError(page);
    await ensureSphereListVisible(page);
    await expect(sphereListItem(page, name)).toHaveCount(0);
    await expect(page.locator('[data-testid="sphere-list-item"]:visible')).toHaveCount(7);
  });
});
