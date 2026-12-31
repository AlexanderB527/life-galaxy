import { expect, test } from '@playwright/test';
import { createGoalInPanel, openSphereGoals, readStore } from './helpers';

test('два браузерных профиля получают общий прогресс', async ({ browser, baseURL }) => {
  const contexts = await Promise.all([browser.newContext(), browser.newContext()]);
  let remote: { revision: string; backup: unknown } | null = null;
  let revision = 0;
  try {
    for (const context of contexts) {
      await context.addInitScript(() => { Reflect.deleteProperty(AbortSignal, 'timeout'); });
      await context.route('https://*.apigw.yandexcloud.net/api/sync', async route => {
        if (route.request().method() === 'GET') return route.fulfill({ json: remote ?? null });
        const body = route.request().postDataJSON();
        if (body.revision !== (remote?.revision ?? null)) {
          return route.fulfill({ status: 409, json: { error: 'Conflict' } });
        }
        remote = { revision: String(++revision), backup: body.backup };
        return route.fulfill({ json: { revision: remote.revision } });
      });
    }
    const [first, second] = await Promise.all(contexts.map(context => context.newPage()));
    await first.goto(baseURL + '/#/galaxy');
    const panel = await openSphereGoals(first, 'Здоровье');
    await createGoalInPanel(first, panel, { title: 'Синтетическая общая цель', metric: 'stages' });
    const connect = async (page: typeof first) => {
      await page.goto(baseURL + '/#/settings');
      await page.getByLabel('Ключ Life Galaxy').fill('synthetic-test-key');
      await page.getByRole('button', { name: 'Подключить синхронизацию' }).click();
      await expect(page.getByText('Прогресс синхронизирован.', { exact: true })).toBeVisible();
    };
    await connect(first);
    await connect(second);
    expect(await readStore(second, 'goals')).toMatchObject([{ title: 'Синтетическая общая цель' }]);
    expect(revision).toBe(1);

    await second.goto(baseURL + '/#/galaxy');
    await createGoalInPanel(second, await openSphereGoals(second, 'Здоровье'), { title: 'Новая цель на втором устройстве', metric: 'stages' });
    await second.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => revision).toBe(2);

    await first.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => readStore(first, 'goals')).toHaveLength(2);
  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});
