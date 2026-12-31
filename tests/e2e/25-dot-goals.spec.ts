import { test, expect } from '@playwright/test';
import { openApp, readStore } from './helpers';

test('DOT preview adds only new goals and rejects an invalid draft', async ({ page }) => {
  await openApp(page, 'settings');
  const section = page.getByRole('region', { name: 'Черновики целей DOT' });
  const input = section.getByLabel('Файл целей DOT (JSON)');
  const draft = {
    format: 'life-galaxy-dot-goals',
    version: 1,
    goals: [{ sphere: 'Личностный рост', title: 'Пробный проект DOT', stages: ['Первый этап'] }],
  };
  const upload = (data: unknown) => input.setInputFiles({
    name: 'goals.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)),
  });

  await upload(draft);
  await expect(section).toContainText('Будет добавлено целей: 1');
  expect(await readStore(page, 'goals')).toHaveLength(0);
  await section.getByRole('button', { name: 'Отмена' }).click();
  expect(await readStore(page, 'goals')).toHaveLength(0);

  await upload(draft);
  await section.getByRole('button', { name: 'Добавить цели' }).click();
  await expect(section.getByRole('status')).toContainText('Добавлено целей: 1');
  const goals = await readStore(page, 'goals');
  expect(goals).toHaveLength(1);
  expect(goals[0]).toMatchObject({
    title: 'Пробный проект DOT', status: 'active', stages: [{ title: 'Первый этап', completed: false }],
  });

  await upload(draft);
  await expect(section).toContainText('Совпадений: 1');
  await expect(section.getByRole('button', { name: 'Добавить цели' })).toBeDisabled();

  await upload({ ...draft, goals: [{ ...draft.goals[0], sphere: 'Несуществующая сфера' }] });
  await expect(section.getByRole('alert')).toContainText('активной сферы');
  expect(await readStore(page, 'goals')).toEqual(goals);
});
