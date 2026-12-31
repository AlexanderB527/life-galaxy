import 'fake-indexeddb/auto';
import { expect, test } from 'vitest';
import { newId, type DailyGoalDraft } from '../domain';
import { createRepository } from './repository';

test('reserve activation writes one linked task, rejects a stale transition and preserves backup', async () => {
  const repository = await createRepository({ dbName: `daily-plan-${newId()}` });
  const sphere = (await repository.loadAll()).spheres[0];
  const draft: DailyGoalDraft = {
    id: newId(), sphereId: sphere.id, title: 'Прогулка', date: '2026-12-30',
    subgoal: '', task: 'Пройти 20 минут', status: 'reserve',
  };
  await repository.saveDailyGoal(draft);
  expect((await repository.loadAll()).tasks).toHaveLength(0);
  const backup = await repository.exportBackup();
  const parent = { ...backup.data.goals[0], id: newId(), horizon: 'quarter' as const, dailyPlan: false, status: 'active' as const };
  backup.data.goals[0].parentId = parent.id;
  backup.data.goals.push(parent);
  await repository.importBackup(backup);
  await expect(repository.saveDailyGoal({ ...draft, status: 'active' }, 'reserve')).rejects.toThrow('подцель');
  const activation = { ...draft, status: 'active' as const, subgoal: 'Выбрать маршрут' };
  const results = await Promise.allSettled([
    repository.saveDailyGoal(activation, 'reserve'),
    repository.saveDailyGoal(activation, 'reserve'),
  ]);
  expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
  await repository.saveDailyGoal(activation);
  const active = await repository.loadAll();
  expect(active.goals).toHaveLength(2);
  expect(active.goals.find((goal) => goal.id === draft.id)?.parentId).toBe(parent.id);
  expect(active.tasks).toMatchObject([{ title: 'Пройти 20 минут', goalId: draft.id, status: 'planned' }]);
  await repository.completeDailyGoal(draft.id);
  const restored = await repository.importBackup(await repository.exportBackup());
  expect(restored.goals.find((goal) => goal.id === draft.id)?.status).toBe('completed');
  expect(restored.tasks[0].status).toBe('planned');
});
