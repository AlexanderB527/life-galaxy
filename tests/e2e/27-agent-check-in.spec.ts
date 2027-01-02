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
  await page.getByRole('button', { name: 'Открыть чат', exact: true }).click();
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

test('события без целей видны в отчёте дня, сфере и квартальном обзоре', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 10, 12));
  await page.route('**/__life-galaxy/planner', route => {
    const { prompt } = route.request().postDataJSON();
    const context = JSON.parse(prompt.slice(prompt.indexOf('\n{') + 1));
    expect(context.date).toBe('2027-01-09');
    expect(context.goals).toBeUndefined();
    const sphere = context.spheres.find((item: { name: string }) => item.name === 'Отношения').index;
    return route.fulfill({ json: { text: JSON.stringify({ reply: 'Предлагаю сохранить событие', checkInUpdates: [
      { type: 'lifeEvent', sphere, title: 'Встретился с девушкой' },
    ] }) } });
  });
  await page.goto('/#/today');
  await page.getByTestId('today-date').fill('2027-01-09');
  const report = page.getByRole('region', { name: 'Отчёт за день' });
  await report.getByLabel('Сфера события').selectOption({ label: 'Здоровье' });
  await report.getByLabel('Что произошло?').fill('Сходил в зал');
  await report.getByRole('button', { name: 'Записать событие' }).click();
  await expect(report.getByLabel('События по сферам')).toContainText('Сходил в зал');
  await report.getByRole('link', { name: 'Рассказать агенту' }).click();
  const panel = page.getByTestId('daily-goal-panel');
  await panel.getByRole('checkbox', { name: /Цели и задачи/ }).uncheck();
  await panel.getByLabel('Сообщение агенту').fill('Встретился с девушкой');
  await panel.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(panel.getByLabel('Предложение агента')).toContainText('Событие · Встретился с девушкой · 2027-01-09');
  expect((await readStore(page, 'notes')).filter(note => !note.journalKind)).toHaveLength(1);
  await panel.getByRole('button', { name: 'Применить изменения' }).click();
  await expect(panel.getByRole('log')).toContainText('Изменения сохранены');
  expect(await readStore(page, 'goals')).toHaveLength(0);
  const notes = (await readStore(page, 'notes')).filter(note => !note.journalKind);
  expect(notes).toHaveLength(2);
  expect(notes.every(note => note.goalId === null && note.occurredOn === '2027-01-09')).toBe(true);
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByRole('button', { name: 'Сфера: Отношения', exact: true }).click();
  await page.getByTestId('sphere-panel-open').click();
  const sphere = page.getByTestId('sphere-panel');
  await sphere.getByRole('tab', { name: 'Заметки' }).click();
  await expect(sphere).toContainText('Встретился с девушкой');
  await expect(sphere).toContainText('2027-01-09 · событие дня');
  await page.goto('/#/results');
  const life = page.getByRole('region', { name: 'События жизни по сферам' });
  await expect(life).toContainText('Здоровье · записей о событиях: 1');
  await expect(life).toContainText('Отношения · записей о событиях: 1');
});

test('отдых и вечерняя сверка сохраняются один раз и не меняют план', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2027, 0, 10, 21, 0));
  await page.goto('/#/today');
  await page.getByRole('button', { name: 'Сегодня отдыхаю' }).click();
  await expect(page.getByRole('button', { name: 'Отменить день отдыха' })).toBeVisible();
  const statusBefore = await readStore(page, 'tasks');
  await page.goto('/#/settings');
  await page.getByLabel('Напоминание «Как прошёл день?»').fill('20:00');
  await page.getByRole('button', { name: 'Включить ежедневно' }).click();
  await expect.poll(async () => (await readStore(page, 'notes')).filter(note => note.journalKind === 'review').length).toBe(1);
  await page.reload();
  await page.goto('/#/today');
  await page.getByText('Журнал действий', { exact: true }).click();
  await expect(page.getByText('Вечерняя сверка', { exact: true })).toBeVisible();
  await expect(page.getByText('Записан день отдыха.', { exact: false })).toBeVisible();
  expect((await readStore(page, 'notes')).filter(note => note.journalKind === 'review')).toHaveLength(1);
  expect(await readStore(page, 'tasks')).toEqual(statusBefore);
});
