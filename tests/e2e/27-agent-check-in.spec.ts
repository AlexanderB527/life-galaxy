import { expect, test } from '@playwright/test';
import { readStore } from './helpers';

test('напоминание открывает обзор и сохраняет итоги после подтверждения', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 31, 20, 59, 0) });
  await page.route('**/__life-galaxy/planner', route => {
    const { prompt } = route.request().postDataJSON();
    const context = JSON.parse(prompt.slice(prompt.indexOf('\n{') + 1));
    let answer: object;
    if (!context.checkIn) {
      const sphere = (name: string) => context.spheres.find((item: { name: string }) => item.name === name).index;
      answer = { reply: 'Две цели', newGoals: [
        { sphere: sphere('Отдых'), title: 'Книга', horizon: 'year', stages: ['Глава 1', 'Глава 2'] },
        { sphere: sphere('Здоровье'), title: 'Дистанция', horizon: 'year', baseline: 1, target: 10, unit: 'км' },
      ] };
    } else if (context.request === 'Читал и гулял') {
      answer = { reply: 'Какие главы и сколько километров?' };
    } else {
      const index = (title: string) => context.goals.find((item: { title: string }) => item.title === title).index;
      expect(context.history.map((item: { text: string }) => item.text)).toContain('Какие главы и сколько километров?');
      answer = { reply: 'Предлагаю сохранить итоги', checkInUpdates: [
        { type: 'stage', index: index('Книга'), stage: 0, done: true },
        { type: 'stage', index: index('Книга'), stage: 1, done: true },
        { type: 'measure', index: index('Дистанция'), value: 4 },
      ] };
    }
    return route.fulfill({ json: { text: JSON.stringify(answer) } });
  });
  const panel = page.getByTestId('daily-goal-panel');
  const input = panel.getByLabel('Сообщение агенту');
  const apply = panel.getByRole('button', { name: 'Применить изменения' });
  await page.goto('/#/galaxy');
  await page.getByTestId('galaxy-map').getByRole('button', { name: 'Агент', exact: true }).click();
  await input.fill('Добавь книгу и дистанцию');
  await input.press('Enter');
  await apply.click();
  await expect(panel.getByRole('log')).toContainText('Изменения сохранены');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.goto('/#/settings');
  await page.getByLabel('Напоминание «Как прошёл день?»').fill('21:00');
  await page.getByRole('button', { name: 'Включить ежедневно' }).click();
  await expect(page.getByText('Ежедневное напоминание включено.', { exact: true })).toBeVisible();
  expect(await page.getByRole('link', { name: 'Рассказать агенту' }).count()).toBe(0);
  await page.clock.fastForward(61_000);
  await page.getByRole('link', { name: 'Рассказать агенту' }).click();
  await expect(panel).toHaveAccessibleName('Как прошёл день?');
  await input.fill('Читал и гулял');
  await input.press('Enter');
  await expect(panel.getByRole('log')).toContainText('Какие главы и сколько километров?');
  await input.fill('Две главы, 4 км');
  await input.press('Enter');
  await expect(panel.getByLabel('Предложение агента')).toContainText('Измерение · 4 км · 2026-12-31');
  expect(await readStore(page, 'measurements')).toHaveLength(0);
  await apply.click();
  await expect(panel.getByRole('log')).toContainText('Изменения сохранены');
  expect(await readStore(page, 'measurements')).toMatchObject([{ value: 4, measuredOn: '2026-12-31' }]);
  const book = (await readStore(page, 'goals')).find(goal => goal.title === 'Книга');
  expect(book?.stages).toMatchObject([{ completed: true }, { completed: true }]);
  expect(book?.status).toBe('active');
});
