import { test, expect } from '@playwright/test';
import {
  clickSettings,
  expectHeading,
  expectNoFatalError,
  openApp,
  screenshot,
} from './helpers';

test.describe('Веб-портал: блок настроек и локальное хранилище', () => {
  test('«Веб-портал в браузере»: локально, без синхронизации, экспорт/импорт, PWA, usage + persist', async ({ page }, testInfo) => {
    await openApp(page);
    await expectNoFatalError(page);
    await clickSettings(page);
    await expectHeading(page, 'Настройки');

    const info = page.getByTestId('web-portal-info');
    await expect(info).toBeVisible();
    const infoText = (await info.innerText()).toLowerCase();
    expect(infoText, 'говорит о локальном хранении в браузере').toMatch(/браузер/);
    expect(infoText, 'говорит об отсутствии синхронизации').toMatch(/синхрониз/);
    expect(infoText, 'упоминает перенос через экспорт/импорт').toMatch(/экспорт|импорт|резервн/);
    expect(infoText, 'упоминает установку PWA/приложения').toMatch(/pwa|установ|главн|приложени/);
    await expect(info).not.toContainText(/NaN|undefined/);

    const usage = page.getByTestId('storage-usage');
    await expect(usage).toBeVisible();
    const usageText = await usage.innerText();
    expect(usageText.trim().length, 'storage usage text is not empty').toBeGreaterThan(0);
    expect(usageText, 'storage usage shows usage or fallback').toMatch(/\d|КБ|МБ|Б|недоступ|нет данных/i);
    await expect(usage).not.toContainText(/NaN|undefined/);

    const status = page.getByTestId('storage-status');
    const persistButton = page.getByTestId('storage-persist');
    const supported = await page.evaluate(() => typeof navigator.storage?.persist === 'function');
    const alreadyPersisted = await page.evaluate(async () => {
      try {
        return typeof navigator.storage?.persisted === 'function' ? await navigator.storage.persisted() : false;
      } catch {
        return false;
      }
    });

    if (supported) {
      if (alreadyPersisted) {
        // уже защищено: статус должен сообщать об этом (кнопка может быть скрыта/disabled)
        if ((await status.count()) > 0) {
          await expect(status).toContainText(/защищ|постоян|сохран/i);
        }
      } else {
        await expect(persistButton, 'кнопка запроса постоянного хранилища').toBeVisible();
        await expect(persistButton).toBeEnabled();
        const role = await persistButton.getAttribute('role');
        if (role) expect(['button']).toContain(role);
        const buttonName = await persistButton.innerText();
        expect(buttonName.toLowerCase()).toMatch(/защит|постоян|сохран/);
        await persistButton.click();
        await expect(status).toBeVisible();
        await expect(status).toContainText(/\S/);
        await expect(status).toHaveAttribute('role', /^(status|alert)$/);
        await expect(status).not.toContainText(/NaN|undefined/);
        const statusText = (await status.innerText()).toLowerCase();
        expect(statusText).toMatch(/защищ|постоян|сохран|браузер|поддерж|отказ|не удалось|разреш/);
      }
    } else {
      // без поддержки StorageManager.persist кнопка не обязательна или неактивна
      if ((await persistButton.count()) > 0) {
        await expect(persistButton).toBeDisabled();
      }
    }

    // регрессия: версия и панель обновлений остались на месте
    await expect(page.getByTestId('app-version')).toContainText(/\d+\.\d+\.\d+/);
    await expect(page.getByTestId('update-check')).toBeVisible();

    await screenshot(page, testInfo, 'settings-web-portal');
  });
});
