import { expect, test, type Page } from '@playwright/test';
import { createFreshBackup } from '../../agent/fileStore';
import { dailyGoalFromDraft, toDateKey } from '../../src/domain';

test('карточки длинных целей на заполненном рукаве не перекрывают друг друга и агента', async ({ page }) => {
  const backup = createFreshBackup();
  const sphere = backup.data.spheres[0];
  for (let i = 1; i <= 7; i++) {
    backup.data.goals.push(dailyGoalFromDraft({
      id: 'reserve-' + i, sphereId: sphere.id, date: toDateKey(), status: 'reserve',
      title: 'Проверить длинное название резервной цели номер ' + i,
      subgoal: 'Выбрать пример', task: 'Открыть пример',
    }));
  }
  await page.goto('/#/settings');
  await page.getByTestId('backup-import-input').setInputFiles({
    name: 'test.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)),
  });
  await page.getByRole('button', { name: 'Импортировать', exact: true }).click();
  await expect(page.getByText(/Импорт выполнен/)).toBeVisible();
  await page.goto('/#/galaxy');
  await page.getByRole('button', { name: 'Рукав: ' + sphere.name }).press('Enter');
  const panel = page.getByTestId('daily-goal-panel');
  await expect(panel.locator('.daily-goal-node')).toHaveCount(7);
  expect(await panel.getByRole('button').evaluateAll((buttons) => {
    const boxes = buttons.map(button => button.getBoundingClientRect());
    return boxes.some((b, i) => boxes.slice(i + 1).some(c =>
      b.left < c.right && c.left < b.right && b.top < c.bottom && c.top < b.bottom));
  })).toBe(false);
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await panel.getByRole('button', { name: /номер 7/ }).click();
  await expect(panel.getByLabel('Детали цели')).toContainText('Открыть пример');
});

async function openSphere(page: Page) {
  await page.goto('/#/galaxy');
  await page.getByRole('button', { name: 'Сфера: Здоровье', exact: true }).click();
}

test('ИИ по умолчанию обсуждает квартал и продолжает разговор без создания дневной цели', async ({ page }) => {
  const prompts: string[] = [];
  await page.route('**/__life-galaxy/planner', async route => {
    prompts.push(route.request().postDataJSON().prompt);
    await route.fulfill({ json: { text: JSON.stringify({ reply: 'Выберите один результат на квартал и способ его проверить.' }) } });
  });
  await openSphere(page);
  await page.locator('.constellation-agent').click();
  const panel = page.getByTestId('daily-goal-panel');
  const mode = panel.getByLabel('Режим');
  const input = panel.getByLabel('Сообщение агенту');
  await expect(mode).toHaveValue('remote');
  const question = 'как можно структурировать цели? что можно взять за основу на квартал';
  await input.fill(question);
  await input.press('Enter');
  await expect(panel.getByLabel('Данные запроса OpenCode Go')).toContainText(question);
  expect(prompts).toHaveLength(0);
  await panel.getByRole('button', { name: 'Подтвердить и отправить' }).click();
  await expect(panel.getByRole('status')).toContainText('один результат');
  await expect(panel.getByLabel('Название цели')).toHaveCount(0);
  await input.fill('Как разбить его по неделям?');
  await input.press('Enter');
  await expect(panel.locator('pre')).toContainText('способ его проверить');
  await panel.getByRole('button', { name: 'Отмена' }).click();
  await mode.selectOption('local');
  await input.fill('Как выбрать подходящий темп?');
  await input.press('Enter');
  await panel.getByRole('button', { name: 'Обсудить последний вопрос с ИИ' }).click();
  await expect(mode).toHaveValue('remote');
  await expect(input).toHaveValue('Как выбрать подходящий темп?');
  expect(prompts).toHaveLength(1);
});

test('центр галактики открывает чат с выбором сферы мышью и с клавиатуры', async ({ page }) => {
  await page.goto('/#/galaxy');
  const map = page.getByTestId('galaxy-map');
  const agent = map.getByRole('button', { name: 'Агент', exact: true });
  await expect(agent).toBeVisible();
  const box = (await agent.boundingBox())!;
  const sky = (await map.boundingBox())!;
  expect(box.width).toBeGreaterThanOrEqual(44);
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(Math.abs(box.x + box.width / 2 - sky.x - sky.width / 2)).toBeLessThan(2);
  expect(Math.abs(box.y + box.height / 2 - sky.y - sky.height / 2)).toBeLessThan(2);
  await agent.click();
  await page.getByRole('button', { name: 'Открыть чат', exact: true }).click();
  const panel = page.getByTestId('daily-goal-panel');
  await panel.getByLabel('Режим').selectOption('local');
  await panel.getByLabel('Сфера', { exact: true }).selectOption({ label: 'Отдых' });
  await panel.getByLabel('Сообщение агенту').fill('Хочу прочитать главу');
  await panel.getByLabel('Сообщение агенту').press('Enter');
  await expect(panel.getByLabel('Название цели')).toHaveValue('прочитать главу');
  await page.keyboard.press('Escape');
  await agent.press('Enter');
  await page.getByRole('button', { name: 'Открыть чат', exact: true }).click();
  await expect(panel.getByRole('log')).toBeVisible();
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByRole('button', { name: 'Сфера: Здоровье', exact: true }).click();
  await expect(map.locator('.constellation-agent')).toBeVisible();
  await expect(map.locator('.galaxy-agent')).toHaveCount(0);
});

test('центр созвездия открывает диалог, уточнения сохраняются в своей сфере', async ({ page }) => {
  await openSphere(page);
  const panel = page.getByTestId('daily-goal-panel');
  await page.locator('.constellation-agent').click();
  const scope = panel.getByLabel('Сфера', { exact: true });
  const first = await scope.inputValue();
  await panel.getByLabel('Режим').selectOption('local');
  const input = panel.getByLabel('Сообщение агенту');
  await panel.getByRole('button', { name: 'Создай цель' }).click();
  await expect(panel.getByRole('status')).toContainText('Какого результата');
  await input.fill('Пройти 6 000 шагов');
  await input.press('Enter');
  await panel.getByLabel('Подцель').fill('Дойти до парка');
  await input.fill('Измени только задачу на Выйти в 17 часов');
  await input.press('Enter');
  await expect(panel.getByLabel('Связанная задача')).toHaveValue('Выйти в 17 часов');
  await expect(panel.getByLabel('Подцель')).toHaveValue('Дойти до парка');
  await scope.selectOption({ label: 'Отдых' });
  await expect(scope).not.toHaveValue(first);
  await expect(panel.getByRole('log')).not.toContainText('Пройти 6 000 шагов');
  await expect(panel.getByLabel('Название цели')).toHaveCount(0);
  await scope.selectOption(first);
  await expect(panel.getByRole('log')).toContainText('Пройти 6 000 шагов');
  expect(await panel.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await panel.getByRole('button', { name: 'Применить' }).click();
  await expect(panel.getByRole('status')).toContainText('добавлена в работу');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByRole('button', { name: 'Дневные цели' }).click();
  await panel.locator('.core-chat').click();
  await expect(panel.getByRole('log')).toContainText('Измени только задачу');
  await panel.getByRole('button', { name: 'План на день' }).click();
  await expect(panel.getByRole('status')).toContainText('Выйти в 17 часов');
  await panel.getByRole('button', { name: 'Очистить чат' }).click();
  await panel.getByRole('button', { name: 'Удалить переписку' }).click();
  await expect(panel.getByRole('log')).not.toContainText('Выйти в 17 часов');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await expect(panel.getByRole('button', { name: /Пройти 6 000 шагов/ })).toBeVisible();
});

test('помощь в форме не заменяет ручную подцель и самостоятельный черновик чата', async ({ page }) => {
  await openSphere(page);
  const panel = page.getByTestId('daily-goal-panel');
  await page.locator('.constellation-agent').click();
  await panel.getByLabel('Режим').selectOption('local');
  await panel.getByLabel('Сообщение агенту').fill('Хочу сделать зарядку');
  await panel.getByLabel('Сообщение агенту').press('Enter');
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.getByRole('button', { name: '+ Цель на день' }).click();
  await panel.getByLabel('Название цели').fill('Прочитать книгу');
  await panel.getByLabel('Подцель').fill('Закончить главу');
  await panel.getByRole('button', { name: 'Заполнить с агентом' }).click();
  await panel.getByRole('button', { name: 'Отправить' }).click();
  await panel.getByRole('button', { name: 'Перенести в форму' }).click();
  await expect(panel.getByLabel('Подцель')).toHaveValue('Закончить главу');
  await expect(panel.getByLabel('Связанная задача')).toHaveValue(/Открыть книгу/);
  await panel.getByRole('button', { name: 'Закрыть' }).click();
  await page.reload();
  await page.locator('.constellation-agent').click();
  await expect(panel.getByLabel('Название цели')).toHaveValue('сделать зарядку');
  await expect(panel.getByRole('log')).toContainText('Помоги заполнить цель');
  await expect(panel).toContainText('В работе 0');
});

test('предпросмотр точен, история отключается, частичный ответ не стирает правки', async ({ page }) => {
  const customInstruction = 'Уточняй сроки.';
  await page.addInitScript(instruction => {
    localStorage.setItem('life-galaxy.planner.instruction', instruction);
  }, customInstruction);
  const sent: string[] = [];
  await page.route('**/__life-galaxy/planner', async (route) => {
    sent.push(route.request().postDataJSON().prompt);
    await route.fulfill({ json: { text: JSON.stringify({ reply: 'Исправлено', goal: { task: 'Выйти пораньше' } }) } });
  });
  await openSphere(page);
  await page.locator('.constellation-agent').click();
  const panel = page.getByTestId('daily-goal-panel');
  const input = panel.getByLabel('Сообщение агенту');
  await panel.getByLabel('Режим').selectOption('local');
  await input.fill('Хочу пройти 5000 шагов');
  await input.press('Enter');
  await panel.getByLabel('Подцель').fill('Моя подцель');
  await panel.getByLabel('Режим').selectOption('remote');
  await input.fill('Измени задачу');
  await input.press('Enter');
  const confirmation = panel.getByLabel('Данные запроса OpenCode Go');
  const preview = confirmation.locator('pre');
  const expandContext = confirmation.getByText('Какой контекст отправится', { exact: true });
  await expect(confirmation).toContainText('Измени задачу');
  await expect(confirmation).not.toContainText('Ты персональный ассистент Life Galaxy');
  await expect(confirmation).not.toContainText(customInstruction);
  await expect(preview).toBeHidden();
  await expandContext.click();
  await expect(preview).toContainText('Хочу пройти 5000 шагов');
  await panel.getByRole('button', { name: 'Отмена' }).click();
  expect(sent).toHaveLength(0);
  await panel.getByLabel('Последние 6 сообщений').uncheck();
  await panel.getByLabel('Цели и задачи').uncheck();
  await input.press('Enter');
  await expect(preview).not.toContainText('Хочу пройти 5000 шагов');
  await expect(preview).toContainText('Моя подцель');
  const context = JSON.parse((await preview.textContent())!);
  await panel.getByRole('button', { name: 'Подтвердить и отправить' }).click();
  await expect(panel.getByLabel('Связанная задача')).toHaveValue('Выйти пораньше');
  expect(sent).toHaveLength(1);
  const { instruction, request, ...sentContext } = JSON.parse(sent[0].slice(sent[0].indexOf('\n{') + 1));
  expect(instruction).toBe(customInstruction);
  expect(request).toBe('Измени задачу');
  expect(sentContext).toEqual(context);
  await expect(panel.getByLabel('Подцель')).toHaveValue('Моя подцель');
  await expect(panel).toContainText('В работе 0');
  await panel.getByLabel('Черновик', { exact: true }).uncheck();
  await panel.getByLabel('Связанная задача').fill('Личная правка');
  await input.fill('Как оценить результат?');
  await input.press('Enter');
  await expect(preview).not.toContainText('Моя подцель');
  await expect(preview).not.toContainText('Личная правка');
  await panel.getByRole('button', { name: 'Подтвердить и отправить' }).click();
  await expect(panel.getByRole('status')).toContainText('Исправлено');
  await expect(panel.getByLabel('Связанная задача')).toHaveValue('Личная правка');
  expect(sent).toHaveLength(2);
});

test('запрос формы восстанавливается после перезагрузки без повторной отправки', async ({ page }) => {
  const methods: string[] = [];
  await page.route('**/__life-galaxy/planner**', async (route) => {
    methods.push(route.request().method());
    if (route.request().method() === 'POST') return route.abort();
    await route.fulfill({ json: { text: JSON.stringify({ reply: 'Готово', goal: { task: 'Открыть книгу' } }) } });
  });
  await openSphere(page);
  const open = page.getByRole('button', { name: '+ Цель на день' });
  const panel = page.getByTestId('daily-goal-panel');
  const help = panel.getByRole('button', { name: 'Заполнить с агентом' });
  await open.click();
  await panel.getByLabel('Название цели').fill('Прочитать главу');
  await help.click();
  await panel.getByLabel('Режим').selectOption('remote');
  await panel.getByRole('button', { name: 'Предпросмотр запроса' }).click();
  await panel.getByRole('button', { name: 'Подтвердить и отправить' }).click();
  await expect(panel.getByRole('alert')).toBeVisible();
  await page.reload();
  await open.click();
  await expect(panel.getByLabel('Название цели')).toHaveValue('Прочитать главу');
  await help.click();
  await panel.getByRole('button', { name: 'Восстановить ответ' }).click();
  await expect(panel.getByLabel('Связанная задача')).toHaveValue('Открыть книгу');
  await panel.getByRole('button', { name: 'Перенести в форму' }).click();
  await expect(panel.getByLabel('Название цели')).toHaveValue('Прочитать главу');
  expect(methods).toEqual(['POST', 'GET']);
});
