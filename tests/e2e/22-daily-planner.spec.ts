import { expect, test } from '@playwright/test';

test('локальный агент готовит черновик, сохраняет его после перезагрузки и добавляет связанную задачу', async ({ page }) => {
  await page.goto('/#/today');
  await page.getByRole('button', { name: 'Агент', exact: true }).click();
  const panel = page.getByTestId('daily-goal-panel');
  await panel.getByLabel('Режим').selectOption('local');
  await panel.getByLabel('Сообщение агенту').fill('Добавь цель: пройти 6 000 шагов');
  await panel.getByRole('button', { name: 'Отправить', exact: true }).click();
  await expect(panel.getByLabel('Название цели')).toHaveValue('пройти 6 000 шагов');
  await panel.getByLabel('Подцель').fill('2 000 шагов до обеда');
  await panel.getByLabel('Связанная задача').fill('Пройтись после завтрака');
  await page.reload();
  await page.getByRole('button', { name: 'Агент', exact: true }).click();
  await expect(panel.getByLabel('Связанная задача')).toHaveValue('Пройтись после завтрака');
  await panel.getByRole('button', { name: 'Применить' }).click();
  await expect(panel.getByRole('status')).toContainText('Цель добавлена в работу');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.getByTestId('task-item').filter({ hasText: 'Пройтись после завтрака' })).toHaveCount(1);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(page.viewportSize()!.width);
});

test('OpenCode получает запрос только после подтверждения просмотра', async ({ page }) => {
  let sent = 0;
  await page.route('**/__life-galaxy/planner', async (route) => {
    sent += 1;
    expect(route.request().postDataJSON().prompt).toContain('Предложи дневную цель');
    await route.fulfill({ json: { text: JSON.stringify({ reply: 'Черновик готов', goal: { title: 'Прогулка', subgoal: 'Выбрать маршрут', task: 'Пройтись 20 минут' } }) } });
  });
  await page.goto('/#/today');
  await page.getByRole('button', { name: 'Агент', exact: true }).click();
  const panel = page.getByTestId('daily-goal-panel');
  await panel.getByLabel('Режим').selectOption('remote');
  await panel.getByLabel('Сообщение агенту').fill('Предложи дневную цель');
  await panel.getByRole('button', { name: 'Предпросмотр запроса' }).click();
  await expect(panel.getByLabel('Данные запроса OpenCode Go')).toContainText('Предложи дневную цель');
  expect(sent).toBe(0);
  await panel.getByRole('button', { name: 'Подтвердить и отправить' }).click();
  await expect(panel.getByLabel('Название цели')).toHaveValue('Прогулка');
  expect(sent).toBe(1);
});

test('резерв открывается на рукаве, цель переводится в работу и завершается отдельно от задачи', async ({ page }) => {
  await page.goto('/#/galaxy');
  await page.getByRole('button', { name: 'Сфера: Здоровье', exact: true }).click();
  await page.getByRole('button', { name: '+ Цель на день' }).click();
  const panel = page.getByTestId('daily-goal-panel');
  await panel.getByLabel('Название цели').fill('Дневная прогулка');
  await panel.getByLabel('Статус').selectOption('reserve');
  await panel.getByRole('button', { name: 'Создать цель' }).click();
  await expect(panel.getByRole('status')).toContainText('Цель добавлена в резерв');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByTestId('sphere-back').click();
  const arm = page.getByRole('button', { name: 'Рукав: Здоровье' });
  await arm.focus();
  await arm.press('Enter');
  await panel.getByRole('button', { name: 'Дневная прогулка В резерве' }).click();
  await panel.getByRole('button', { name: 'В работу', exact: true }).click();
  await panel.getByLabel('Подцель').fill('Выбрать маршрут');
  await panel.getByLabel('Связанная задача').fill('Пройтись 20 минут');
  await panel.getByRole('button', { name: 'Применить' }).click();
  await expect(panel.getByRole('status')).toContainText('Цель добавлена в работу');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.goto('/#/today');
  await page.getByRole('button', { name: 'Дневная прогулка · В работе' }).click();
  const subgoal = panel.getByRole('checkbox', { name: 'Подцель · Выбрать маршрут' });
  await subgoal.click();
  await expect(subgoal).toBeChecked();
  await panel.getByRole('button', { name: 'Завершить цель' }).click();
  await expect(panel.getByRole('status')).toContainText('Цель выполнена');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.getByRole('button', { name: 'Дневная прогулка · Выполнена' })).toBeVisible();
  await expect(page.getByTestId('task-item').filter({ hasText: 'Пройтись 20 минут' })).toContainText('В плане');
});

test('после перезагрузки агент восстанавливает ответ без повторной отправки', async ({ page }) => {
  await page.route('**/__life-galaxy/planner?request=*', async (route) => {
    expect(route.request().method()).toBe('GET');
    await route.fulfill({ json: { text: '{"reply":"Уже полученный ответ"}' } });
  });
  await page.goto('/#/today');
  await page.evaluate(() => localStorage.setItem('life-galaxy.daily-agent.request', JSON.stringify({
    id: 'existing-request-id', scopeId: 'sphere', date: '2026-12-30', reserveIds: [],
  })));
  await page.reload();
  await page.getByRole('button', { name: 'Агент', exact: true }).click();
  const panel = page.getByTestId('daily-goal-panel');
  await panel.getByRole('button', { name: 'Восстановить ответ' }).click();
  await expect(panel.getByRole('status')).toContainText('Уже полученный ответ');
});
