import { expect, test } from '@playwright/test';
import { closeSphereOverlay, createGoalInPanel, openSphereGoals, readStore } from './helpers';

test('два браузерных профиля получают общий прогресс', async ({ browser, baseURL }, testInfo) => {
  const { viewport, isMobile, hasTouch } = testInfo.project.use;
  const contexts = await Promise.all([browser.newContext({ viewport, isMobile, hasTouch }),
    browser.newContext({ viewport, isMobile, hasTouch })]);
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
    await createGoalInPanel(first, panel, { title: 'Подцель синхронизации', metric: 'stages', parent: 'Синтетическая общая цель' });
    await closeSphereOverlay(first);
    const connect = async (page: typeof first) => {
      await page.goto(baseURL + '/#/settings');
      await page.getByLabel('Ключ Life Galaxy').fill('synthetic-test-key');
      await page.getByRole('button', { name: 'Подключить синхронизацию' }).click();
      await expect(page.getByText('Прогресс синхронизирован.', { exact: true })).toBeVisible();
    };
    await connect(first);
    await connect(second);
    const goals = await readStore(second, 'goals');
    const parent = goals.find(goal => goal.title === 'Синтетическая общая цель');
    const child = goals.find(goal => goal.title === 'Подцель синхронизации');
    expect(parent).toBeDefined();
    expect(child?.parentId).toBe(parent?.id);
    expect(revision).toBe(1);

    await second.goto(baseURL + '/#/galaxy?sphere=' + parent?.sphereId);
    await second.getByRole('button', { name: 'Список', exact: true }).click();
    await second.getByRole('button', { name: 'Синтетическая общая цель', exact: true }).click();
    const board = second.getByLabel('Рабочее пространство цели');
    await board.getByRole('button', { name: 'Подцель синхронизации', exact: true }).click();
    await expect(board.getByRole('heading', { name: 'Подцель синхронизации' })).toBeVisible();
    await board.getByText('+ Новая задача', { exact: true }).click();
    await board.getByRole('button', { name: 'Запланировать' }).click();
    await second.getByLabel('Название задачи', { exact: true }).fill('Синхронная задача');
    await second.getByLabel('Дата', { exact: true }).fill('2030-01-03');
    await second.getByRole('button', { name: 'Добавить задачу', exact: true }).click();
    await expect(board.getByLabel('Статус задачи Синхронная задача')).toHaveValue('planned');
    await board.getByLabel('Статус задачи Синхронная задача').selectOption('done');
    await board.getByRole('button', { name: 'Заметки', exact: true }).click();
    await board.getByRole('button', { name: '+ Заметка', exact: true }).click();
    await board.getByLabel('Заголовок заметки').fill('Синхронная заметка');
    await board.getByLabel('Текст заметки').fill('Проверка общего прогресса.');
    await board.getByRole('button', { name: 'Сохранить заметку' }).click();
    await board.getByLabel('Статус заметки Синхронная заметка').selectOption('ready');
    await expect(board.getByLabel('Статус заметки Синхронная заметка')).toHaveValue('ready');
    await second.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => revision).toBe(2);

    await first.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => readStore(first, 'tasks')).toMatchObject([{ title: 'Синхронная задача', goalId: child?.id, status: 'done' }]);
    expect(await readStore(first, 'notes')).toMatchObject([{ title: 'Синхронная заметка', goalId: child?.id, boardStatus: 'ready' }]);
    expect(await second.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(1);
    await first.goto(baseURL + '/#/today');
    await first.getByTestId('today-date').fill('2026-07-12');
    await first.getByLabel('Сфера события').selectOption({ label: 'Здоровье' });
    await first.getByLabel('Что произошло?').fill('Тренировка без связанной цели');
    await first.getByRole('button', { name: 'Записать событие' }).click();
    await expect(first.getByLabel('События по сферам')).toContainText('Тренировка без связанной цели');
    await first.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => revision).toBe(3);
    await second.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(async () => (await readStore(second, 'notes')).find(item => item.occurredOn === '2026-07-12'))
      .toMatchObject({ title: 'Тренировка без связанной цели', goalId: null });

  } finally {
    await Promise.all(contexts.map(context => context.close()));
  }
});

test('из центрального агента запускается крупный Pomodoro для новой задачи', async ({ page }) => {
  await page.goto('/#/galaxy');
  await page.getByTestId('galaxy-map').getByRole('button', { name: 'Агент', exact: true }).click();
  const menu = page.getByTestId('galaxy-agent-menu');
  await expect(menu.getByRole('button', { name: 'Открыть чат' })).toBeVisible();
  await menu.getByRole('button', { name: 'Новая задача' }).click();
  const dialog = page.getByRole('dialog', { name: 'Новая задача с Pomodoro' });
  await expect(dialog.getByText('25:00')).toBeVisible();
  await dialog.getByLabel('Название задачи').fill('Фокус на тестовой задаче');
  await dialog.getByRole('button', { name: 'Начать Pomodoro' }).click();
  await expect(page.getByRole('timer')).toBeVisible();
  const size = await page.getByRole('timer').boundingBox();
  expect(size?.width).toBeGreaterThan(120);
  expect(await readStore(page, 'tasks')).toMatchObject([{ title: 'Фокус на тестовой задаче', inProgress: true }]);
});
