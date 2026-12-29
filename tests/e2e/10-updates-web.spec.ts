import { test, expect } from '@playwright/test';
import {
  assertLocalNetworkOnly,
  clickSettings,
  expectHeading,
  expectNoFatalError,
  monitorNetwork,
  openApp,
} from './helpers';

test.describe('AC11 (web-часть): версия приложения и панель обновлений', () => {
  test('настройки показывают версию; в браузере кнопка обновлений сообщает про Android и не ходит в сеть', async ({ page }) => {
    const network = monitorNetwork(page);
    await openApp(page);
    await expectNoFatalError(page);
    await clickSettings(page);
    await expectHeading(page, 'Настройки');

    const version = page.locator('[data-testid="app-version"], [data-testid="update-current-version"]').first();
    await expect(version).toBeVisible();
    await expect(version).toContainText(/\d+\.\d+\.\d+/);

    await expect(page.getByRole('heading', { name: 'Обновления' })).toBeVisible();
    const checkButton = page.getByRole('button', { name: 'Проверить обновления' });
    await expect(checkButton).toBeVisible();
    await checkButton.click();

    const status = page.getByTestId('update-status');
    await expect(status).toBeVisible();
    await expect(status).toContainText(/Android/i);
    await expect(status).not.toContainText(/NaN|undefined/);

    // в веб-режиме GitHub API не запрашивается
    assertLocalNetworkOnly(network);
    const githubRequests = network.filter((entry) => /github/i.test(entry.url));
    expect(githubRequests, 'no GitHub requests in web/PWA mode').toEqual([]);
  });
});
