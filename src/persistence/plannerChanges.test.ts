import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { newId } from '../domain';
import { prepareChange } from '../domain/plannerChanges';
import { createRepository } from './repository';

test('управление через агента сохраняет связи и отклоняет устаревшие правки', async () => {
  const repo = await createRepository({ dbName: newId() });
  const date = '2026-12-30';
  const sphereId = (await repo.loadAll()).spheres[0].id;
  const propose = async (action: unknown) => prepareChange(action, await repo.loadAll(), sphereId, date);
  const initial = await propose({ type: 'create', title: 'Проект', horizon: 'quarter', stages: ['Демо'] });
  expect((await repo.loadAll()).goals).toHaveLength(0);
  await repo.applyPlannerChange(initial);
  const parent = (await repo.loadAll()).goals[0];
  const edit = await propose({ type: 'update', index: 0, title: 'Переименовать' });
  await repo.applyPlannerChange(await propose({ type: 'stage', index: 0, stage: 0, done: true }));
  await expect(repo.applyPlannerChange(edit)).rejects.toThrow(/измен/);
  await repo.applyPlannerChange(await propose({ type: 'create', horizon: parent.horizon, parent: 0, title: 'Прототип', task: 'Открыть редактор' }));
  const saved = await repo.loadAll();
  expect(saved.goals.find(g => g.parentId === parent.id)?.id).toBe(saved.tasks[0].goalId);
  expect(saved.goals.find(g => g.id === parent.id)?.stages[0].completed).toBe(true);
  await expect(propose({ type: 'update', index: 42, status: 'completed' })).rejects.toThrow();
  await expect(propose({ type: 'create', title: 'Ошибка', horizon: 'global', parent: 42 })).rejects.toThrow();
  await expect(propose({ type: 'measure', index: 0, value: 1 })).rejects.toThrow();
  await expect(propose({ type: 'update', index: 0, status: 'lost' })).rejects.toThrow();
});

test('измерения и задачи независимы, границы сферы и удаление проверяются', async () => {
  const repo = await createRepository({ dbName: newId() });
  const [sphere, other] = (await repo.loadAll()).spheres;
  const propose = async (action: unknown) => prepareChange(action, await repo.loadAll(), sphere.id, '2026-12-30');
  const apply = async (action: unknown) => repo.applyPlannerChange(await propose(action));
  await apply({ type: 'create', title: 'Дистанция', horizon: 'year', baseline: 1, target: 10, unit: 'км' });
  const id = (await repo.loadAll()).goals[0].id;
  expect(() => prepareChange({ type: 'update', index: 0, title: 'Чужая' },
    { spheres: [other], goals: [], tasks: [], measurements: [] }, other.id, '2026-12-30', [id])).toThrow();
  await apply({ type: 'measure', index: 0, value: 4 });
  await apply({ type: 'task', index: 0, title: 'Выбрать маршрут' });
  await apply({ type: 'task', index: 0, task: 0, date: '2026-12-31' });
  await apply({ type: 'task', index: 0, task: 0, done: true });
  const saved = await repo.loadAll();
  expect(saved.tasks[0]).toMatchObject({ status: 'done', date: '2026-12-31', goalId: id });
  expect(saved.measurements[0]).toMatchObject({ goalId: id, value: 4 });
  expect(saved.goals[0].status).toBe('active');
  await expect(propose({ type: 'delete', index: 0 })).rejects.toThrow();
  await apply({ type: 'update', index: 0, status: 'archived' });
  expect((await repo.loadAll()).goals[0].status).toBe('archived');
  await apply({ type: 'update', index: 0, status: 'active' });
  await apply({ type: 'create', title: 'Пустая', horizon: 'week' });
  await apply({ type: 'delete', index: (await repo.loadAll()).goals.findIndex(g => g.title === 'Пустая') });
  expect((await repo.loadAll()).goals).toHaveLength(1);
});
