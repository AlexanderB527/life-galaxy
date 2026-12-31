import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  SPHERE_COLORS,
  createBackup,
  createEmptyData,
} from '../src/domain';
import type { Backup, DataSnapshot } from '../src/domain';
import { FileStore } from './fileStore';
import { AgentTools } from './tools';

const T0 = '2026-01-01T09:00:00.000Z';
const tempDirs: string[] = [];

async function setup() {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'life-galaxy-tools-'));
  tempDirs.push(dir);
  const dataPath = path.join(dir, 'life-galaxy.json');
  const store = new FileStore({ dataPath });
  await store.ensureFile();
  const tools = new AgentTools(store);
  const spheres = await tools.listSpheres();
  const byName = (name: string) => {
    const sphere = spheres.find((item) => item.name === name);
    if (!sphere) throw new Error(`no sphere ${name}`);
    return sphere;
  };
  return { dir, dataPath, store, tools, spheres, byName };
}

async function expectReject(promise: Promise<unknown>, pattern?: RegExp): Promise<void> {
  let error: unknown;
  try {
    await promise;
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(Error);
  if (pattern) expect((error as Error).message).toMatch(pattern);
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('AgentTools read tools on fresh profile', () => {
  it('get_overview summarizes 6 default spheres, empty tasks and default habit day', async () => {
    const { tools } = await setup();
    const overview = await tools.getOverview({ date: '2026-12-29' });
    expect(overview.date).toBe('2026-12-29');
    expect(overview.spheres).toHaveLength(6);
    expect(overview.spheres.every((s) => s.goalsCount === 0 && s.tasksCount === 0 && s.notesCount === 0)).toBe(true);
    expect(overview.totals).toMatchObject({ spheres: 6, goals: 0, tasks: 0, notes: 0 });
    expect(overview.goals).toEqual([]);
    expect(overview.tasksToday).toEqual([]);
    expect(overview.taskStatsToday).toEqual({
      planned: 0,
      done: 0,
      cancelled: 0,
      active: 0,
      percent: null,
    });
    expect(overview.habitDay).toMatchObject({
      date: '2026-12-29',
      mode: 'standard',
      completedHabitIds: [],
    });
    expect(overview.habits).toEqual([]);
    expect(overview.recentNotes).toEqual([]);

    const state = await tools.getState();
    expect(state.format).toBe('life-galaxy-backup');
    expect(state.data.spheres).toHaveLength(6);
    await expectReject(tools.getOverview({ date: '2025-02-29' }));
  });
});

describe('AgentTools sphere tools', () => {
  it('creates, updates, archives/unarchives and lists spheres with validation', async () => {
    const { tools, byName, store } = await setup();
    const health = byName('Здоровье');
    const created = await tools.createSphere({ name: 'Проекты', description: 'Мои проекты' });
    expect(created.color).toBe(SPHERE_COLORS[0]);
    expect(created.patternIndex).toBe(0);
    expect(created.archived).toBe(false);
    expect(created.description).toBe('Мои проекты');

    const updated = await tools.updateSphere({
      id: created.id,
      name: 'Проекты и идеи',
      color: '#123456',
      patternIndex: 4,
    });
    expect(updated.name).toBe('Проекты и идеи');
    expect(updated.color).toBe('#123456');
    expect(updated.patternIndex).toBe(4);
    expect(updated.updatedAt >= created.updatedAt).toBe(true);

    const archived = await tools.archiveSphere({ id: created.id });
    expect(archived.archived).toBe(true);
    expect((await tools.listSpheres()).some((s) => s.id === created.id)).toBe(true);
    expect((await tools.listSpheres({ includeArchived: false })).some((s) => s.id === created.id)).toBe(false);

    const restored = await tools.archiveSphere({ id: created.id, archived: false });
    expect(restored.archived).toBe(false);

    const before = JSON.stringify(await store.read());
    await expectReject(tools.createSphere({ name: '   ' }));
    await expectReject(tools.updateSphere({ id: 'missing', name: 'X' }));
    await expectReject(tools.updateSphere({ id: health.id, name: '' }));
    await expectReject(tools.archiveSphere({ id: 'missing' }));
    expect(JSON.stringify(await store.read())).toBe(before);
  });
});

describe('AgentTools goal tools', () => {
  it('creates goals with app defaults, resolves sphere by exact name, and validates', async () => {
    const { tools, byName, store } = await setup();
    const health = byName('Здоровье');
    const stageGoal = await tools.createGoal({ title: 'Научиться медитировать', sphereId: 'Здоровье' });
    expect(stageGoal.sphereId).toBe(health.id);
    expect(stageGoal.horizon).toBe('quarter');
    expect(stageGoal.metricType).toBe('stages');
    expect(stageGoal.status).toBe('active');
    expect(stageGoal.parentId).toBeNull();
    expect(stageGoal.stages).toEqual([]);

    const numeric = await tools.createGoal({
      title: 'Похудеть',
      sphere: 'Здоровье',
      metricType: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 80,
      unit: 'кг',
    });
    expect(numeric.sphereId).toBe(health.id);
    expect(numeric.baseline).toBe(100);
    expect(numeric.target).toBe(80);

    const child = await tools.createGoal({
      title: 'Квартальная подцель',
      sphereId: health.id,
      parentId: stageGoal.id,
      stages: [{ title: 'Этап 1' }, { title: 'Этап 2', completed: true }],
    });
    expect(child.parentId).toBe(stageGoal.id);
    expect(child.horizon).toBe('month');
    expect(child.stages).toHaveLength(2);
    expect(child.stages[0].id.trim().length).toBeGreaterThan(0);
    expect(child.stages[0].completed).toBe(false);

    const grandchild = await tools.createGoal({
      title: 'Недельная подцель',
      sphereId: health.id,
      parentId: child.id,
    });
    expect(grandchild.horizon).toBe('week');

    const updated = await tools.updateGoal({ id: stageGoal.id, title: 'Медитация', status: 'completed' });
    expect(updated.title).toBe('Медитация');
    expect(updated.status).toBe('completed');
    expect(updated.updatedAt >= stageGoal.updatedAt).toBe(true);

    const dayGoal = await tools.createGoal({
      title: 'Дневная',
      sphereId: health.id,
      horizon: 'day',
    });
    await expectReject(
      tools.createGoal({ title: 'Подцель дня', sphereId: health.id, parentId: dayGoal.id }),
      /День/,
    );

    const before = JSON.stringify(await store.read());
    await expectReject(tools.createGoal({ title: 'Без сферы' }), /сфер/i);
    await expectReject(tools.createGoal({ title: 'Без сферы', sphereId: 'Нет такой' }), /не найдена/i);
    await expectReject(tools.createGoal({ title: '  ', sphereId: health.id }), /Название/);
    await expectReject(
      tools.createGoal({ title: 'Плохая', sphereId: health.id, parentId: 'missing' }),
      /Родительская/,
    );
    await expectReject(
      tools.createGoal({
        title: 'Равные',
        sphereId: health.id,
        metricType: 'numeric',
        direction: 'increase',
        baseline: 10,
        target: 10,
      }),
      /больше/,
    );
    await expectReject(tools.createGoal({ title: 'Числовая без значений', sphereId: health.id, metricType: 'numeric' }));
    await expectReject(tools.updateGoal({ id: 'missing', title: 'X' }), /не найдена/i);
    // A goal cannot become a descendant of itself.
    await expectReject(tools.updateGoal({ id: stageGoal.id, parentId: grandchild.id }), /цикл/i);
    await expectReject(
      tools.updateGoal({
        id: numeric.id,
        metricType: 'numeric',
        baseline: 50,
        target: 50,
      }),
      /больше|меньше/,
    );
    expect(JSON.stringify(await store.read())).toBe(before);

    await tools.updateGoal({ id: child.id, horizon: stageGoal.horizon });
    expect((await store.read()).goals.find((goal) => goal.id === child.id)).toMatchObject({
      horizon: stageGoal.horizon,
      parentId: stageGoal.id,
    });

    const healthGoals = await tools.listGoals({ sphere: 'Здоровье' });
    expect(healthGoals.map((g) => g.id)).toEqual(
      expect.arrayContaining([stageGoal.id, numeric.id, child.id, grandchild.id, dayGoal.id]),
    );
    const progressById = new Map(healthGoals.map((g) => [g.id, g.progress]));
    expect(progressById.get(stageGoal.id)).toBeNull();
    expect(progressById.get(numeric.id)).toBeNull();
    expect(progressById.get(child.id)).toBe(50);
    expect(progressById.get(grandchild.id)).toBeNull();
    expect(progressById.get(dayGoal.id)).toBeNull();
    expect(await tools.listGoals({ sphereId: health.id, status: 'completed' })).toHaveLength(1);
  });
});

describe('AgentTools measurements and progress', () => {
  it('adds/updates/deletes measurements and computes 50% progress without task influence', async () => {
    const { tools, byName } = await setup();
    const health = byName('Здоровье');
    const goal = await tools.createGoal({
      title: 'Похудеть',
      sphereId: health.id,
      metricType: 'numeric',
      direction: 'decrease',
      baseline: 100,
      target: 80,
    });
    const task = await tools.createTask({ title: 'Тренировка', date: '2026-01-10', goalId: goal.id });
    await tools.setTaskStatus({ id: task.id, status: 'done' });

    const first = await tools.addMeasurement({
      goalId: goal.id,
      value: 95,
      measuredOn: '2026-01-05',
      comment: 'Начало',
    });
    const second = await tools.addMeasurement({
      goalId: goal.id,
      value: 90,
      measuredOn: '2026-01-15',
    });
    expect(first.comment).toBe('Начало');
    expect(second.comment).toBe('');

    const overview = await tools.getOverview({ date: '2026-01-10' });
    const goalView = overview.goals.find((g) => g.id === goal.id);
    expect(goalView?.progress).toBe(50);
    expect(goalView?.overachieved).toBe(false);
    expect(overview.taskStatsToday).toMatchObject({ done: 1, active: 1, percent: 100 });

    const history = await tools.listMeasurements({ goalId: goal.id });
    expect(history.map((m) => m.id)).toEqual([first.id, second.id]);

    const corrected = await tools.updateMeasurement({ id: second.id, value: 80, comment: 'Исправлено' });
    expect(corrected.value).toBe(80);
    expect(corrected.comment).toBe('Исправлено');
    const afterCorrect = (await tools.listGoals({ sphereId: health.id })).find((g) => g.id === goal.id);
    expect(afterCorrect?.progress).toBe(100);

    const deleted = await tools.deleteMeasurement({ id: first.id });
    expect(deleted).toEqual({ ok: true, id: first.id });
    expect(await tools.listMeasurements({ goalId: goal.id })).toHaveLength(1);

    const before = JSON.stringify(await tools.getState());
    await expectReject(
      tools.addMeasurement({ goalId: goal.id, value: Number.NaN, measuredOn: '2026-01-20' }),
      /числом/,
    );
    await expectReject(
      tools.addMeasurement({ goalId: goal.id, value: 70, measuredOn: '2026-02-30' }),
      /дата/i,
    );
    await expectReject(tools.addMeasurement({ goalId: 'missing', value: 1, measuredOn: '2026-01-01' }));
    const stagesGoal = await tools.createGoal({ title: 'Этапы', sphereId: health.id });
    const afterCreate = JSON.stringify(await tools.getState());
    await expectReject(
      tools.addMeasurement({ goalId: stagesGoal.id, value: 1, measuredOn: '2026-01-01' }),
      /этапами/,
    );
    expect(JSON.stringify(await tools.getState())).toBe(afterCreate);
    expect(afterCreate).not.toBe(before);

    await expectReject(tools.updateMeasurement({ id: 'missing', value: 1 }));
    await expectReject(tools.deleteMeasurement({ id: 'missing' }));
  });

  it('computes stages progress from completed stages', async () => {
    const { tools, byName } = await setup();
    const health = byName('Здоровье');
    const goal = await tools.createGoal({
      title: 'Этапная',
      sphereId: health.id,
      stages: [
        { title: 'A', completed: true },
        { title: 'B', completed: false },
      ],
    });
    const goals = await tools.listGoals({ sphereId: health.id });
    expect(goals.find((g) => g.id === goal.id)?.progress).toBe(50);
  });
});

describe('AgentTools task tools', () => {
  it('creates tasks with sphereId derived from goal, changes status and reschedules with history', async () => {
    const { tools, byName, store } = await setup();
    const health = byName('Здоровье');
    const goal = await tools.createGoal({ title: 'Цель', sphereId: health.id });

    const derived = await tools.createTask({ title: 'Задача с целью', date: '2026-01-10', goalId: goal.id });
    expect(derived.sphereId).toBe(health.id);
    expect(derived.goalId).toBe(goal.id);
    expect(derived.status).toBe('planned');

    const explicitSphere = await tools.createTask({
      title: 'Задача только со сферой',
      date: '2026-01-11',
      sphereId: 'Здоровье',
    });
    expect(explicitSphere.sphereId).toBe(health.id);
    expect(explicitSphere.goalId).toBeNull();

    const both = await tools.createTask({
      title: 'Обе привязки',
      date: '2026-01-12',
      goalId: goal.id,
      sphereId: null,
    });
    expect(both.sphereId).toBe(health.id);

    await expectReject(tools.createTask({ title: 'Нет цели', date: '2026-01-10', goalId: 'missing' }), /не найдена/i);
    await expectReject(tools.createTask({ title: '  ', date: '2026-01-10' }), /Название/);
    await expectReject(tools.createTask({ title: 'Дата', date: '2026-02-30' }), /дата/i);
    await expectReject(tools.createTask({ title: 'Сфера', date: '2026-01-10', sphereId: 'missing' }), /не найдена/i);

    expect((await tools.listTasks({ date: '2026-01-10' })).map((t) => t.id)).toEqual([derived.id]);
    expect(await tools.listTasks({ from: '2026-01-11', to: '2026-01-12' })).toHaveLength(2);
    expect(await tools.listTasks({ sphereId: health.id })).toHaveLength(3);
    expect(await tools.listTasks({ goalId: goal.id })).toHaveLength(2);

    const plannedBefore = await store.read();
    const rescheduled = await tools.rescheduleTask({ id: derived.id, date: '2026-01-20' });
    expect(rescheduled.date).toBe('2026-01-20');
    expect(rescheduled.status).toBe('planned');
    expect(rescheduled.history).toHaveLength(1);
    expect(rescheduled.history[0]).toMatchObject({
      type: 'reschedule',
      fromDate: '2026-01-10',
      toDate: '2026-01-20',
    });
    const rescheduled2 = await tools.rescheduleTask({ id: derived.id, newDate: '2026-01-21' });
    expect(rescheduled2.date).toBe('2026-01-21');
    expect(rescheduled2.history).toHaveLength(2);
    await expectReject(tools.rescheduleTask({ id: derived.id }), /дату/i);
    await expectReject(tools.rescheduleTask({ id: derived.id, date: '2026-02-30' }), /дата/i);
    expect(plannedBefore.tasks.find((t) => t.id === derived.id)?.date).toBe('2026-01-10');

    const done = await tools.setTaskStatus({ id: derived.id, status: 'done' });
    expect(done.status).toBe('done');
    expect(done.history.some((e) => e.type === 'status' && e.to === 'done')).toBe(true);
    await expectReject(tools.rescheduleTask({ id: derived.id, date: '2026-01-22' }), /Выполненную/);
    expect(await tools.listTasks({ status: 'done' })).toHaveLength(1);

    const cancelled = await tools.setTaskStatus({ id: both.id, status: 'cancelled' });
    expect(cancelled.status).toBe('cancelled');
    const dayStats = (await tools.getOverview({ date: '2026-01-12' })).taskStatsToday;
    expect(dayStats).toEqual({ planned: 0, done: 0, cancelled: 1, active: 0, percent: null });

    await expectReject(tools.setTaskStatus({ id: 'missing', status: 'done' }));
    await expectReject(tools.deleteTask({ id: 'missing' }));
    await tools.deleteTask({ id: explicitSphere.id });
    expect(await tools.listTasks({ date: '2026-01-11' })).toEqual([]);
  });
});

describe('AgentTools habit tools', () => {
  it('manages habits, daily modes and marks without losing marks on mode switch', async () => {
    const { tools, store } = await setup();
    const water = await tools.createHabit({ name: 'Вода', modes: ['minimal', 'standard'] });
    expect(water.archived).toBe(false);
    const defaultModes = await tools.createHabit({ name: 'Прогулка' });
    expect(defaultModes.modes).toEqual(['standard']);

    await expectReject(tools.createHabit({ name: '  ' }), /Название/);
    await expectReject(tools.createHabit({ name: 'Без режимов', modes: [] }), /режим/i);

    const updated = await tools.updateHabit({
      id: water.id,
      description: 'Пить воду',
      modes: ['minimal', 'standard', 'intense'],
    });
    expect(updated.description).toBe('Пить воду');
    expect(updated.modes).toHaveLength(3);

    const emptyDay = await tools.getHabitDay({ date: '2026-01-10' });
    expect(emptyDay).toMatchObject({ date: '2026-01-10', mode: 'standard', completedHabitIds: [] });

    const marked = await tools.setHabitMark({ date: '2026-01-10', habitId: water.id, completed: true });
    expect(marked.completedHabitIds).toEqual([water.id]);
    const idempotent = await tools.setHabitMark({ date: '2026-01-10', habitId: water.id, completed: true });
    expect(idempotent.completedHabitIds).toEqual([water.id]);

    const intense = await tools.setHabitMode({ date: '2026-01-10', mode: 'intense' });
    expect(intense.mode).toBe('intense');
    expect(intense.completedHabitIds).toEqual([water.id]);
    expect((await tools.getHabitDay({ date: '2026-01-10' })).mode).toBe('intense');
    expect((await tools.getHabitDay({ date: '2026-01-11' })).mode).toBe('standard');

    const unmarked = await tools.setHabitMark({ date: '2026-01-10', habitId: water.id, completed: false });
    expect(unmarked.completedHabitIds).toEqual([]);
    await tools.setHabitMark({ date: '2026-01-10', habitId: defaultModes.id, completed: true });

    await expectReject(tools.setHabitMark({ date: '2026-01-10', habitId: 'missing', completed: true }));
    await expectReject(tools.setHabitMode({ date: '2026-02-30', mode: 'standard' }), /дата/i);

    const overview = await tools.getOverview({ date: '2026-01-10' });
    expect(overview.habitDay.mode).toBe('intense');
    expect(overview.habits.find((h) => h.id === defaultModes.id)).toMatchObject({
      applicable: false,
      completed: true,
    });

    const archived = await tools.updateHabit({ id: defaultModes.id, archived: true });
    expect(archived.archived).toBe(true);
    expect((await tools.listHabits({ includeArchived: false })).map((h) => h.id)).toEqual([water.id]);

    await expectReject(tools.updateHabit({ id: 'missing', name: 'X' }));
    await tools.deleteHabit({ id: water.id });
    const dayAfterDelete = await tools.getHabitDay({ date: '2026-01-10' });
    expect(dayAfterDelete.completedHabitIds).toEqual([defaultModes.id]);
    await expectReject(tools.deleteHabit({ id: 'missing' }));
    expect((await store.read()).habits.map((h) => h.id)).toEqual([defaultModes.id]);
  });
});

describe('AgentTools note tools', () => {
  it('creates, searches, updates and deletes notes with links', async () => {
    const { tools, byName } = await setup();
    const health = byName('Здоровье');
    const goal = await tools.createGoal({ title: 'Цель', sphereId: health.id });

    const note = await tools.createNote({
      title: 'Идея',
      body: 'Купить <b>книгу</b> по здоровью',
      sphereId: 'Здоровье',
      goalId: goal.id,
    });
    expect(note.sphereId).toBe(health.id);
    expect(note.goalId).toBe(goal.id);
    const bodyOnly = await tools.createNote({ body: 'Только текст' });
    expect(bodyOnly.title).toBe('');
    expect(bodyOnly.sphereId).toBeNull();

    await expectReject(tools.createNote({ title: '  ', body: ' ' }), /пустой/);
    await expectReject(tools.createNote({ title: 'X', goalId: 'missing' }), /не найдена/i);
    await expectReject(tools.createNote({ title: 'X', sphereId: 'missing' }), /не найдена/i);

    expect((await tools.listNotes({ query: 'КНИГУ' })).map((n) => n.id)).toEqual([note.id]);
    expect((await tools.listNotes({ sphereId: health.id })).map((n) => n.id)).toEqual([note.id]);
    expect(await tools.listNotes({})).toHaveLength(2);

    const updated = await tools.updateNote({
      id: note.id,
      title: 'Новая идея',
      body: 'Обновлено',
      sphereId: null,
      goalId: null,
    });
    expect(updated).toMatchObject({
      title: 'Новая идея',
      body: 'Обновлено',
      sphereId: null,
      goalId: null,
    });
    await expectReject(tools.updateNote({ id: note.id, title: '', body: '' }), /пустой/);
    await expectReject(tools.updateNote({ id: 'missing', title: 'X' }));

    expect(await tools.listNotes({ query: 'обновлено' })).toHaveLength(1);
    await tools.deleteNote({ id: note.id });
    await expectReject(tools.deleteNote({ id: note.id }));
    expect(await tools.listNotes({})).toHaveLength(1);
  });
});

describe('AgentTools quarter_review', () => {
  it('reports task stats for the calendar quarter and goal progress', async () => {
    const { tools, byName } = await setup();
    const health = byName('Здоровье');
    const goal = await tools.createGoal({
      title: 'Числовая',
      sphereId: health.id,
      metricType: 'numeric',
      baseline: 0,
      target: 100,
    });
    await tools.addMeasurement({ goalId: goal.id, value: 25, measuredOn: '2026-02-01' });
    const done = await tools.createTask({ title: 'Готово', date: '2026-01-15' });
    await tools.setTaskStatus({ id: done.id, status: 'done' });
    const planned = await tools.createTask({ title: 'В плане', date: '2026-03-31' });
    await tools.createTask({ title: 'Отменена', date: '2026-02-10' });
    const cancelled = (await tools.listTasks({ date: '2026-02-10' }))[0];
    await tools.setTaskStatus({ id: cancelled.id, status: 'cancelled' });
    await tools.createTask({ title: 'Второй квартал', date: '2026-04-01' });

    const review = await tools.quarterReview({ year: 2026, quarter: 1 });
    expect(review.range).toEqual({ start: '2026-01-01', end: '2026-03-31' });
    expect(review.taskStats).toEqual({
      planned: 1,
      done: 1,
      cancelled: 1,
      active: 2,
      percent: 50,
    });
    expect(review.goals).toHaveLength(1);
    expect(review.goals[0]).toMatchObject({ id: goal.id, progress: 25, overachieved: false });
    expect(planned.id).toBeTruthy();

    await expectReject(tools.quarterReview({ year: 2026, quarter: 5 }));
    await expectReject(tools.quarterReview({ year: 2026, quarter: 0 }));
    await expectReject(tools.quarterReview({ year: 2026.5, quarter: 1 }));
  });
});

describe('AgentTools cascades', () => {
  it('delete_goal removes subtree, measurements, tasks and unlinks notes', async () => {
    const { tools, byName, store } = await setup();
    const health = byName('Здоровье');
    const numericFields = {
      metricType: 'numeric' as const,
      direction: 'increase' as const,
      baseline: 0,
      target: 100,
    };
    const other = await tools.createGoal({ title: 'Другая', sphereId: health.id, ...numericFields });
    const root = await tools.createGoal({ title: 'Корень', sphereId: health.id, parentId: other.id, ...numericFields });
    const child = await tools.createGoal({ title: 'Ребёнок', sphereId: health.id, parentId: root.id, ...numericFields });
    const grand = await tools.createGoal({ title: 'Внук', sphereId: health.id, parentId: child.id, ...numericFields });

    await tools.addMeasurement({ goalId: root.id, value: 1, measuredOn: '2026-01-01' });
    await tools.addMeasurement({ goalId: child.id, value: 2, measuredOn: '2026-01-01' });
    await tools.addMeasurement({ goalId: grand.id, value: 3, measuredOn: '2026-01-01' });
    await tools.addMeasurement({ goalId: other.id, value: 4, measuredOn: '2026-01-01' });
    const tRoot = await tools.createTask({ title: 'Корень', date: '2026-01-01', goalId: root.id });
    const tChild = await tools.createTask({ title: 'Ребёнок', date: '2026-01-01', goalId: child.id });
    const tGrand = await tools.createTask({ title: 'Внук', date: '2026-01-01', goalId: grand.id });
    const tOther = await tools.createTask({ title: 'Другая', date: '2026-01-01', goalId: other.id });
    const tNone = await tools.createTask({ title: 'Без цели', date: '2026-01-01' });
    const nChild = await tools.createNote({ title: 'К ребёнку', goalId: child.id, sphereId: health.id });
    const nOther = await tools.createNote({ title: 'К другой', goalId: other.id });

    const result = await tools.deleteGoal({ id: child.id });
    expect(result.ok).toBe(true);
    const data = await store.read();
    expect(data.goals.map((g) => g.id).sort()).toEqual([other.id, root.id].sort());
    expect(data.measurements.map((m) => m.goalId).sort()).toEqual([other.id, root.id].sort());
    expect(data.tasks.map((t) => t.id).sort()).toEqual([tRoot.id, tOther.id, tNone.id].sort());
    expect(data.tasks.some((t) => [tChild.id, tGrand.id].includes(t.id))).toBe(false);
    expect(data.notes).toHaveLength(2);
    const storedChild = data.notes.find((n) => n.id === nChild.id);
    expect(storedChild?.goalId).toBeNull();
    expect(storedChild?.sphereId).toBe(health.id);
    expect(data.notes.find((n) => n.id === nOther.id)?.goalId).toBe(other.id);

    await expectReject(tools.deleteGoal({ id: child.id }));
  });

  it('delete_sphere cascades goals, measurements, tasks and unlinks notes', async () => {
    const { tools, store } = await setup();
    const sphereA = await tools.createSphere({ name: 'Сфера A' });
    const sphereB = await tools.createSphere({ name: 'Сфера B' });
    const numericFields = {
      metricType: 'numeric' as const,
      direction: 'increase' as const,
      baseline: 0,
      target: 100,
    };
    const aRoot = await tools.createGoal({ title: 'A root', sphereId: sphereA.id, ...numericFields });
    const aChild = await tools.createGoal({ title: 'A child', sphereId: sphereA.id, parentId: aRoot.id, ...numericFields });
    const bRoot = await tools.createGoal({ title: 'B root', sphereId: sphereB.id, ...numericFields });
    await tools.addMeasurement({ goalId: aRoot.id, value: 1, measuredOn: '2026-01-01' });
    await tools.addMeasurement({ goalId: aChild.id, value: 2, measuredOn: '2026-01-01' });
    await tools.addMeasurement({ goalId: bRoot.id, value: 3, measuredOn: '2026-01-01' });
    const tAGoal = await tools.createTask({ title: 'A goal', date: '2026-01-01', goalId: aRoot.id });
    const tASphere = await tools.createTask({ title: 'A sphere', date: '2026-01-01', sphereId: sphereA.id });
    const tBGoal = await tools.createTask({ title: 'B goal', date: '2026-01-01', goalId: bRoot.id });
    const tBSphere = await tools.createTask({ title: 'B sphere', date: '2026-01-01', sphereId: sphereB.id });
    const tNone = await tools.createTask({ title: 'None', date: '2026-01-01' });
    const nA = await tools.createNote({ title: 'A only', sphereId: sphereA.id });
    const nAChild = await tools.createNote({ title: 'A child', sphereId: sphereA.id, goalId: aChild.id });
    const nBChild = await tools.createNote({ title: 'B with A goal', sphereId: sphereB.id, goalId: aChild.id });
    const nB = await tools.createNote({ title: 'B', sphereId: sphereB.id, goalId: bRoot.id });
    const nNone = await tools.createNote({ title: 'None' });

    const result = await tools.deleteSphere({ id: sphereA.id });
    expect(result.ok).toBe(true);
    const data = await store.read();
    expect(data.spheres.some((s) => s.id === sphereA.id)).toBe(false);
    expect(data.spheres.some((s) => s.id === sphereB.id)).toBe(true);
    expect(data.goals.map((g) => g.id)).toEqual([bRoot.id]);
    expect(data.measurements.map((m) => m.goalId)).toEqual([bRoot.id]);
    expect(data.tasks.map((t) => t.id).sort()).toEqual([tBGoal.id, tBSphere.id, tNone.id].sort());
    expect(data.tasks.some((t) => [tAGoal.id, tASphere.id].includes(t.id))).toBe(false);
    expect(data.notes).toHaveLength(5);
    const noteById = new Map(data.notes.map((n) => [n.id, n]));
    expect(noteById.get(nA.id)).toMatchObject({ sphereId: null, goalId: null });
    expect(noteById.get(nAChild.id)).toMatchObject({ sphereId: null, goalId: null });
    expect(noteById.get(nBChild.id)).toMatchObject({ sphereId: sphereB.id, goalId: null });
    expect(noteById.get(nB.id)).toMatchObject({ sphereId: sphereB.id, goalId: bRoot.id });
    expect(noteById.get(nNone.id)).toMatchObject({ sphereId: null, goalId: null });

    await expectReject(tools.deleteSphere({ id: sphereA.id }));
  });
});

describe('AgentTools import_state', () => {
  function makeBackup(): Backup {
    const data: DataSnapshot = createEmptyData();
    data.spheres = [
      {
        id: 'imp-s1',
        name: 'Импорт',
        description: 'Из файла',
        color: '#1FAF5B',
        patternIndex: 0,
        archived: false,
        createdAt: T0,
        updatedAt: T0,
      },
    ];
    data.notes = [
      {
        id: 'imp-n1',
        title: 'Заметка',
        body: 'Текст',
        sphereId: 'imp-s1',
        goalId: null,
        createdAt: T0,
        updatedAt: T0,
      },
    ];
    return createBackup(data, T0);
  }

  it('replaces state from direct object, wrapped object or JSON string', async () => {
    const { tools, store } = await setup();
    const backup = makeBackup();

    const first = await tools.importState(backup);
    expect(first.ok).toBe(true);
    expect((await store.read()).spheres.map((s) => s.name)).toEqual(['Импорт']);

    const wrapped = await tools.importState({ backup });
    expect(wrapped.ok).toBe(true);

    const backup2 = makeBackup();
    backup2.data.spheres[0].name = 'Через строку';
    await tools.importState(JSON.stringify(backup2));
    expect((await tools.listSpheres()).map((s) => s.name)).toEqual(['Через строку']);
  });

  it('rejects invalid import without touching the file', async () => {
    const { tools, store } = await setup();
    const before = await store.readBackup();
    await expectReject(tools.importState({ format: 'wrong' }));
    await expectReject(tools.importState('{ not json'));
    await expectReject(tools.importState({}));
    await expectReject(tools.importState(null));
    const invalid = makeBackup();
    invalid.data.notes[0].goalId = 'missing';
    await expectReject(tools.importState(invalid), /цель/i);
    expect(await store.readBackup()).toEqual(before);
  });
});
