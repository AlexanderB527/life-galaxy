import { expect, test } from '@playwright/test';
import { readStore } from './helpers';

test('черновая цель уточняется в чате, её этапы отмечаются в галактике и списке', async ({ page }) => {
  const title = 'Прочитать три главы за месяц';
  const raw = 'Хочу больше читать\nХочу регулярно гулять';
  const clarification = 'Три главы в этом месяце и прогулка по субботам';
  const prompts: string[] = [];
  await page.route('**/__life-galaxy/planner', async (route) => {
    const { prompt } = route.request().postDataJSON();
    prompts.push(prompt);
    const { spheres } = JSON.parse(prompt.slice(prompt.indexOf('\n{') + 1));
    const sphereIndex = (name: string) => spheres.find((sphere: { name: string }) => sphere.name === name).index;
    await route.fulfill({ json: { text: JSON.stringify(prompts.length === 1
      ? { reply: 'Сколько глав и к какому сроку?' }
      : { reply: 'Предлагаю конкретную цель', newGoals: [
        { sphere: sphereIndex('Здоровье'), title, horizon: 'month', stages: ['Первая глава', 'Вторая глава'] },
        { sphere: sphereIndex('Отдых'), title: 'Гулять каждую субботу', horizon: 'month' },
      ] }
    ) } });
  });

  await page.goto('/#/galaxy');
  await page.getByTestId('galaxy-map').getByRole('button', { name: 'Агент', exact: true }).click();
  await page.getByRole('button', { name: 'Открыть чат', exact: true }).click();
  const panel = page.getByTestId('daily-goal-panel');
  const input = panel.getByLabel('Сообщение агенту');
  const send = panel.getByRole('button', { name: 'Отправить', exact: true });
  await expect(panel.getByLabel('Сфера', { exact: true })).toHaveCount(0);
  await input.fill(raw);
  expect(prompts).toHaveLength(0);
  await send.click();
  await expect(panel.getByRole('log')).toContainText('Сколько глав и к какому сроку?');
  await expect(panel.getByLabel('Данные запроса OpenCode Go')).toHaveCount(0);
  expect(prompts).toHaveLength(1);
  expect(prompts[0]).toContain(JSON.stringify(raw));
  expect(await readStore(page, 'goals')).toHaveLength(0);
  await input.fill(clarification);
  await input.press('Enter');
  await expect(panel.getByLabel('Предложение агента')).toContainText(title);
  await expect(panel.getByLabel('Предложение агента')).toContainText('Гулять каждую субботу');
  expect(prompts).toHaveLength(2);
  expect(prompts[1]).toContain(JSON.stringify(raw));
  expect(prompts[1]).toContain('Сколько глав и к какому сроку?');
  expect(prompts[1]).toContain(clarification);
  expect(await readStore(page, 'goals')).toHaveLength(0);
  await panel.getByRole('button', { name: 'Применить изменения' }).click();
  await expect(panel.getByRole('log')).toContainText('Изменения сохранены');
  await panel.getByRole('button', { name: 'Закрыть' }).click();

  await page.getByRole('button', { name: 'Сфера: Здоровье', exact: true }).click();
  const star = page.getByTestId('goal-star');
  const dialog = page.getByRole('dialog', { name: 'Редактировать цель' });
  const first = dialog.getByRole('checkbox', { name: 'Первая глава' });
  const second = dialog.getByRole('checkbox', { name: 'Вторая глава' });
  const progress = dialog.getByTestId('goal-form-progress');
  const close = dialog.getByRole('button', { name: 'Отмена' });
  await star.click();
  await dialog.getByLabel('Название', { exact: true }).fill('Несохранённое название');
  await first.check();
  await expect(progress).toHaveText('50%');
  await expect(second).not.toBeChecked();
  await expect(dialog.getByLabel('Название', { exact: true })).toHaveValue('Несохранённое название');
  await close.click();

  await page.getByRole('button', { name: 'Список', exact: true }).click();
  const row = page.getByRole('button', { name: title, exact: true });
  await row.click();
  await expect(first).toBeChecked();
  await first.uncheck();
  await second.check();
  await expect(progress).toHaveText('50%');
  await expect(dialog.evaluate(el => el.scrollWidth - el.clientWidth)).resolves.toBeLessThanOrEqual(1);
  await close.click();
  await expect(row).toBeFocused();
  await page.reload();
  await row.click();
  await expect(first).not.toBeChecked();
  await expect(second).toBeChecked();
  const saved = await readStore(page, 'goals');
  expect(saved).toHaveLength(2);
  expect(saved.find(goal => goal.title === title)).toMatchObject({ status: 'active' });
  expect(new Set(saved.map(goal => goal.sphereId)).size).toBe(2);
});

test('квартальная подцель остаётся на рукаве до начала квартала и сохраняет родителя', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 31, 12));
  await page.route('**/__life-galaxy/planner', async route => {
    const { prompt } = route.request().postDataJSON();
    const { spheres } = JSON.parse(prompt.slice(prompt.indexOf('\n{') + 1));
    const { index: sphere } = spheres.find((item: { name: string }) => item.name === 'Здоровье');
    await route.fulfill({ json: { text: JSON.stringify({ reply: 'Предлагаю годовую цель и квартальную подцель', newGoals: [
      { sphere, title: 'Годовой результат', horizon: 'year' },
      { sphere, title: 'Результат второго квартала', horizon: 'quarter', parentInBatch: 0, date: '2027-06-30' },
      { sphere, title: 'Результат первого квартала', horizon: 'quarter', parentInBatch: 0, date: '2027-03-31' },
    ] }) } });
  });
  await page.goto('/#/galaxy');
  await page.getByTestId('galaxy-map').getByRole('button', { name: 'Агент', exact: true }).click();
  await page.getByRole('button', { name: 'Открыть чат', exact: true }).click();
  const panel = page.getByTestId('daily-goal-panel');
  await panel.getByLabel('Сообщение агенту').fill('Добавь годовой результат и его подцель на второй квартал');
  await panel.getByRole('button', { name: 'Отправить', exact: true }).click();
  const offer = panel.getByLabel('Предложение агента');
  await expect(offer).toContainText('Родитель · Годовой результат');
  await expect(offer).toContainText('На рукаве · начало 2027-04-01');
  await offer.getByRole('button', { name: 'Применить изменения' }).click();
  await expect(panel.getByRole('log')).toContainText('Изменения сохранены');
  const saved = await readStore(page, 'goals');
  const parent = saved.find(goal => goal.title === 'Годовой результат');
  const child = saved.find(goal => goal.title === 'Результат второго квартала');
  expect(parent).toBeDefined();
  expect(child?.parentId).toBe(parent?.id);
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByRole('button', { name: 'Сфера: Здоровье', exact: true }).click();
  await expect(page.getByTestId('goal-star')).toHaveCount(1);
  await page.getByTestId('sphere-back').click();
  const arm = page.getByRole('button', { name: 'Рукав: Здоровье' });
  await expect(arm.locator('circle > title')).toHaveCount(0);
  await page.keyboard.press('Tab');
  await arm.focus();
  await expect(arm).toHaveCSS('outline-style', 'none');
  await expect(arm.locator('.spiral-arm-hit')).toHaveCSS('stroke', 'rgba(145, 202, 255, 0.314)');
  await arm.press('Enter');
  await expect(panel.locator('.daily-goal-node')).toHaveText([
    /Результат первого квартала/, /Результат второго квартала/,
  ]);
  await panel.getByRole('button', { name: /Результат второго квартала/ }).click();
  const card = page.getByRole('dialog', { name: 'Редактировать цель' });
  await expect(card).toContainText('На рукаве до 2027-04-01');
  await card.getByRole('button', { name: 'Отмена' }).click();
  await page.clock.setFixedTime(new Date(2027, 3, 1, 12));
  await page.reload();
  await expect(page.getByTestId('goal-star')).toHaveCount(3);
  await expect(page.locator(`[data-from-id="${parent!.id}"]`)).toHaveCount(2);
});
