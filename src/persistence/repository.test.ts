import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SPHERE_PRESETS,
  createBackup,
  createEmptyData,
  explainGoalProgress,
} from '../domain';
import type {
  Backup,
  DataSnapshot,
  Goal,
  Habit,
  HabitDay,
  Measurement,
  Note,
  Sphere,
  Task,
} from '../domain';
import { createRepository } from './repository';

const T0 = '2026-01-01T09:00:00.000Z';
const T1 = '2026-01-02T10:00:00.000Z';

let counter = 0;
function uniqueDbName(): string {
  counter += 1;
  return `life-galaxy-test-${Date.now()}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function makeSphere(overrides: Partial<Sphere> = {}): Sphere {
  return {
    id: 's1',
    name: 'Тестовая сфера',
    description: '',
    color: '#80b7ff',
    patternIndex: 0,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeGoal(overrides: Partial<Goal> = {}): Goal {
  return {
    id: 'g1',
    sphereId: 's1',
    parentId: null,
    horizon: 'year',
    title: 'Цель',
    description: '',
    reason: '',
    startState: '',
    targetState: '',
    metricType: 'numeric',
    unit: '',
    direction: 'increase',
    baseline: 0,
    target: 100,
    stages: [],
    status: 'active',
    startDate: null,
    targetDate: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeMeasurement(overrides: Partial<Measurement> = {}): Measurement {
  return {
    id: 'm1',
    goalId: 'g1',
    value: 25,
    measuredOn: '2026-01-10',
    comment: '',
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: 't1',
    title: 'Задача',
    description: '',
    date: '2026-01-10',
    goalId: null,
    status: 'planned',
    history: [],
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeHabit(overrides: Partial<Habit> = {}): Habit {
  return {
    id: 'h1',
    name: 'Вода',
    description: '',
    modes: ['minimal', 'standard', 'intense'],
    archived: false,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeHabitDay(overrides: Partial<HabitDay> = {}): HabitDay {
  return {
    date: '2026-01-10',
    mode: 'standard',
    completedHabitIds: [],
    updatedAt: T0,
    ...overrides,
  };
}

function makeNote(overrides: Partial<Note> = {}): Note {
  return {
    id: 'n1',
    title: 'Заметка',
    body: 'Текст',
    sphereId: null,
    goalId: null,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

function makeFullData(): DataSnapshot {
  return {
    spheres: [
      makeSphere({ id: 's1', name: 'Сфера 1' }),
      makeSphere({ id: 's2', name: 'Сфера 2', color: '#83d6ae', patternIndex: 1 }),
    ],
    goals: [
      makeGoal({ id: 'g1', sphereId: 's1' }),
      makeGoal({ id: 'g2', sphereId: 's1', parentId: 'g1', horizon: 'quarter' }),
      makeGoal({ id: 'g3', sphereId: 's2' }),
    ],
    measurements: [makeMeasurement({ id: 'm1', goalId: 'g1', value: 90, measuredOn: '2026-01-15' })],
    tasks: [
      makeTask({ id: 't1', goalId: 'g1', status: 'done' }),
      makeTask({ id: 't2', goalId: null, date: '2026-01-11' }),
    ],
    habits: [makeHabit({ id: 'h1' })],
    habitDays: [
      makeHabitDay({ date: '2026-01-05', mode: 'intense', completedHabitIds: ['h1'], updatedAt: T1 }),
      makeHabitDay({ date: '2026-01-06', mode: 'minimal', completedHabitIds: [] }),
    ],
    notes: [
      makeNote({ id: 'n1', sphereId: 's1', goalId: 'g1' }),
      makeNote({ id: 'n2', sphereId: null, goalId: null }),
    ],
  };
}

async function createEmptyRepo(): Promise<Awaited<ReturnType<typeof createRepository>>> {
  const repo = await createRepository({ dbName: uniqueDbName() });
  await repo.importBackup(createBackup(createEmptyData(), T0));
  return repo;
}

describe('repository schema and seeding', () => {
  it('creates the current stores and seeds the 6 default spheres once', async () => {
    const dbName = uniqueDbName();
    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expect(snapshot.spheres).toHaveLength(6);
    expect(snapshot.spheres).toHaveLength(DEFAULT_SPHERE_PRESETS.length);
    expect(snapshot.goals).toEqual([]);
    expect(snapshot.measurements).toEqual([]);
    expect(snapshot.tasks).toEqual([]);
    expect(snapshot.habits).toEqual([]);
    expect(snapshot.habitDays).toEqual([]);
    expect(snapshot.notes).toEqual([]);
    expect(new Set(snapshot.spheres.map((sphere) => sphere.id)).size).toBe(6);

    for (const preset of DEFAULT_SPHERE_PRESETS) {
      const sphere = snapshot.spheres.find((item) => item.name === preset.name);
      expect(sphere).toBeDefined();
      expect(sphere?.color).toBe(preset.color);
      expect(sphere?.patternIndex).toBe(preset.patternIndex);
      expect(sphere?.description).toBe(preset.description);
      expect(sphere?.archived).toBe(false);
      expect(Number.isNaN(Date.parse(sphere?.createdAt ?? ''))).toBe(false);
      expect(sphere?.createdAt).toBe(sphere?.updatedAt);
    }

    const raw = await openDB(dbName);
    for (const store of [
      'spheres',
      'goals',
      'measurements',
      'tasks',
      'habits',
      'habitDays',
      'notes',
      'reviews',
      'meta',
    ]) {
      expect(raw.objectStoreNames.contains(store)).toBe(true);
    }
    expect(await raw.get('meta', 'seeded')).toBe(true);
    expect(await raw.get('meta', 'schemaVersion')).toBe(4);
    raw.close();

    const reopened = await createRepository({ dbName });
    const snapshot2 = await reopened.loadAll();
    expect(snapshot2.spheres).toHaveLength(6);
    expect(new Set(snapshot2.spheres.map((sphere) => sphere.id))).toEqual(
      new Set(snapshot.spheres.map((sphere) => sphere.id)),
    );
  });

  it('does not reseed after all spheres were deleted', async () => {
    const dbName = uniqueDbName();
    const repo = await createRepository({ dbName });
    const { spheres } = await repo.loadAll();
    for (const sphere of spheres) {
      await repo.remove('spheres', sphere.id);
    }
    expect((await repo.loadAll()).spheres).toEqual([]);

    const reopened = await createRepository({ dbName });
    expect((await reopened.loadAll()).spheres).toEqual([]);
  });

  it('uses life-galaxy as the default database name', async () => {
    const repo = await createRepository();
    expect((await repo.loadAll()).spheres).toHaveLength(6);
    const raw = await openDB('life-galaxy');
    expect(raw.name).toBe('life-galaxy');
    raw.close();
  });
});

describe('repository CRUD', () => {
  it('put upserts, putMany writes in bulk, remove deletes including habitDays by date', async () => {
    const repo = await createEmptyRepo();

    const sphere = makeSphere({ id: 's-custom', name: 'Своя' });
    await repo.put('spheres', sphere);
    await repo.put('spheres', { ...sphere, name: 'Обновлённая' });
    let snapshot = await repo.loadAll();
    expect(snapshot.spheres).toHaveLength(1);
    expect(snapshot.spheres[0].name).toBe('Обновлённая');

    await repo.put('goals', makeGoal({ id: 'g-custom', sphereId: 's-custom' }));
    await repo.put('measurements', makeMeasurement({ id: 'm-custom', goalId: 'g-custom' }));
    await repo.put('habits', makeHabit({ id: 'h-custom' }));
    await repo.put('notes', makeNote({ id: 'n-custom' }));
    snapshot = await repo.loadAll();
    expect(snapshot.goals.map((item) => item.id)).toEqual(['g-custom']);
    expect(snapshot.measurements.map((item) => item.id)).toEqual(['m-custom']);
    expect(snapshot.habits.map((item) => item.id)).toEqual(['h-custom']);
    expect(snapshot.notes.map((item) => item.id)).toEqual(['n-custom']);

    const tasks = [
      makeTask({ id: 't1', date: '2026-01-10' }),
      makeTask({ id: 't2', date: '2026-01-11' }),
      makeTask({ id: 't3', date: '2026-01-12' }),
    ];
    await repo.putMany('tasks', tasks);
    await repo.putMany('tasks', []);
    snapshot = await repo.loadAll();
    expect(snapshot.tasks.map((task) => task.id).sort()).toEqual(['t1', 't2', 't3']);
    await repo.remove('tasks', 't2');
    snapshot = await repo.loadAll();
    expect(snapshot.tasks.map((task) => task.id).sort()).toEqual(['t1', 't3']);

    const day = makeHabitDay({ date: '2026-01-10', mode: 'standard', completedHabitIds: ['h-custom'] });
    await repo.put('habitDays', day);
    await repo.put('habitDays', makeHabitDay({ date: '2026-01-11' }));
    await repo.put('habitDays', { ...day, mode: 'intense', completedHabitIds: ['h-custom'] });
    snapshot = await repo.loadAll();
    expect(snapshot.habitDays).toHaveLength(2);
    expect(snapshot.habitDays.find((item) => item.date === '2026-01-10')?.mode).toBe('intense');
    await repo.remove('habitDays', '2026-01-10');
    snapshot = await repo.loadAll();
    expect(snapshot.habitDays.map((item) => item.date)).toEqual(['2026-01-11']);
  });
});

describe('repository backup', () => {
  it('exportBackup returns a valid backup of the current snapshot', async () => {
    const repo = await createEmptyRepo();
    const data = makeFullData();
    await repo.putMany('spheres', data.spheres);
    await repo.putMany('goals', data.goals);
    await repo.putMany('measurements', data.measurements);
    await repo.putMany('tasks', data.tasks);
    await repo.putMany('habits', data.habits);
    await repo.putMany('habitDays', data.habitDays);
    await repo.putMany('notes', data.notes);
    const snapshot = await repo.loadAll();

    const backup = await repo.exportBackup();
    expect(backup.format).toBe('life-galaxy-backup');
    expect(backup.schemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(backup.exportedAt))).toBe(false);
    expect(backup.data).toEqual(snapshot);
    expect(backup.data).toEqual(data);
  });

  it('importBackup restores all entities on a clean profile and replaces seeded spheres', async () => {
    const source = await createEmptyRepo();
    const data = makeFullData();
    await source.putMany('spheres', data.spheres);
    await source.putMany('goals', data.goals);
    await source.putMany('measurements', data.measurements);
    await source.putMany('tasks', data.tasks);
    await source.putMany('habits', data.habits);
    await source.putMany('habitDays', data.habitDays);
    await source.putMany('notes', data.notes);
    const exported = await source.exportBackup();

    const destination = await createRepository({ dbName: uniqueDbName() });
    expect((await destination.loadAll()).spheres).toHaveLength(6);

    const restored = await destination.importBackup(clone(exported));
    expect(restored).toEqual(data);
    expect(await destination.loadAll()).toEqual(data);
    expect(restored.spheres.some((sphere) => sphere.name === 'Карьера')).toBe(false);
    expect(restored.goals).toHaveLength(3);
    expect(restored.measurements).toHaveLength(1);
    expect(restored.tasks).toHaveLength(2);
    expect(restored.habits).toHaveLength(1);
    expect(restored.habitDays).toHaveLength(2);
    expect(restored.notes).toHaveLength(2);
  });

  it('importBackup of empty data clears everything and marks DB as seeded', async () => {
    const dbName = uniqueDbName();
    const repo = await createRepository({ dbName });
    await repo.importBackup(createBackup(makeFullData(), T0));
    const empty = createBackup(createEmptyData(), T0);
    const restored = await repo.importBackup(empty);
    expect(restored).toEqual(createEmptyData());
    expect(await repo.loadAll()).toEqual(createEmptyData());

    const raw = await openDB(dbName);
    expect(await raw.get('meta', 'seeded')).toBe(true);
    raw.close();

    const reopened = await createRepository({ dbName });
    expect((await reopened.loadAll()).spheres).toEqual([]);
  });

  it('rejects invalid backups and leaves existing data untouched', async () => {
    const repo = await createRepository({ dbName: uniqueDbName() });
    const valid = createBackup(makeFullData(), T0);
    await repo.importBackup(clone(valid));
    const before = await repo.loadAll();

    const brokenRef = clone(valid);
    brokenRef.data.goals[0].sphereId = 'missing';
    const duplicateSphere = clone(valid);
    duplicateSphere.data.spheres.push(clone(duplicateSphere.data.spheres[0]));
    const badDate = clone(valid);
    badDate.data.tasks[0].date = '2026-02-30';
    const cycle = clone(valid);
    cycle.data.goals[0].parentId = 'g2';
    const unknownHabit = clone(valid);
    unknownHabit.data.habitDays[0].completedHabitIds = ['missing'];

    const badInputs: unknown[] = [
      null,
      'not json object',
      {},
      { ...clone(valid), format: 'wrong' },
      { ...clone(valid), schemaVersion: 2 },
      brokenRef,
      duplicateSphere,
      badDate,
      cycle,
      unknownHabit,
    ];

    for (const bad of badInputs) {
      let thrown: unknown;
      try {
        await repo.importBackup(bad);
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeInstanceOf(Error);
      expect((thrown as Error).message.length).toBeGreaterThan(0);
      expect(await repo.loadAll()).toEqual(before);
    }
  });

  it('aborts the import transaction when a write fails', async () => {
    const repo = await createEmptyRepo();
    await repo.importBackup(createBackup(makeFullData(), T0));
    const before = await repo.loadAll();

    // Different content: spheres would be replaced before the failing goal write.
    const replacement = makeFullData();
    replacement.spheres[0].name = 'Изменённая сфера';
    const bad = clone(createBackup(replacement, T0)) as Backup;
    const goal = bad.data.goals[0] as unknown as Record<string, unknown>;
    Object.defineProperty(goal, 'boom', {
      enumerable: true,
      get() {
        throw new Error('boom');
      },
    });

    await expect(repo.importBackup(bad)).rejects.toThrow();
    expect(await repo.loadAll()).toEqual(before);
  });
});

it('confirms the current result explicitly and round-trips the evidence in both backup formats', async () => {
  const repo = await createEmptyRepo();
  const goal = makeGoal({ direction: 'decrease', baseline: 110, target: 90 });
  const first = makeMeasurement({ value: 100 });
  await repo.put('spheres', makeSphere());
  await repo.put('goals', goal);
  await repo.put('measurements', first);
  const partial = explainGoalProgress(goal, [first]);
  expect(partial.basis).toContain('Снижение');
  expect(partial.progress?.percent).toBe(50);
  await expect(repo.confirmGoalAchievement(goal.id, T0, partial.basis, '')).rejects.toThrow('почему');
  expect((await repo.loadAll()).goals[0].status).toBe('active');

  const target = { ...first, value: 90, updatedAt: T1 };
  await repo.put('measurements', target);
  expect((await repo.loadAll()).goals[0].status).toBe('active');
  await expect(repo.confirmGoalAchievement(goal.id, T0, partial.basis, 'Результат проверен')).rejects.toThrow('изменились');
  const achieved = explainGoalProgress(goal, [target]);
  await repo.confirmGoalAchievement(goal.id, T0, achieved.basis, '');
  await repo.put('measurements', first);
  const completed = (await repo.loadAll()).goals[0];
  expect(completed).toMatchObject({ status: 'completed', achievement: { basis: achieved.basis, reason: '' } });
  expect(explainGoalProgress(completed, [first]).progress?.percent).toBe(50);

  const legacy = await repo.exportBackup();
  expect(legacy.schemaVersion).toBe(1);
  expect((await repo.importBackup(legacy)).goals[0].achievement).toEqual(completed.achievement);
  await repo.put('reviews', {
    id: 'review', periodStart: '2026-01-01', asOf: '2026-01-10',
    createdAt: T0, conclusion: 'Итог', facts: [achieved.basis],
  });
  const current = await repo.exportBackup();
  expect(current.schemaVersion).toBe(2);
  expect((await repo.importBackup(current)).goals[0].achievement).toEqual(completed.achievement);
});

describe('repository cascades', () => {
  it('deleteGoalCascade removes subtree, measurements, tasks and unlinks notes', async () => {
    const repo = await createEmptyRepo();
    await repo.putMany('spheres', [makeSphere({ id: 'sA' }), makeSphere({ id: 'sB', name: 'B' })]);
    await repo.putMany('goals', [
      makeGoal({ id: 'gA1', sphereId: 'sA' }),
      makeGoal({ id: 'gA2', sphereId: 'sA', parentId: 'gA1', horizon: 'quarter' }),
      makeGoal({ id: 'gA3', sphereId: 'sA', parentId: 'gA2', horizon: 'month' }),
      makeGoal({ id: 'gB1', sphereId: 'sB' }),
    ]);
    await repo.putMany('measurements', [
      makeMeasurement({ id: 'mA1', goalId: 'gA1' }),
      makeMeasurement({ id: 'mA2', goalId: 'gA2' }),
      makeMeasurement({ id: 'mA3', goalId: 'gA3' }),
      makeMeasurement({ id: 'mB1', goalId: 'gB1' }),
    ]);
    await repo.putMany('tasks', [
      makeTask({ id: 'tA1', goalId: 'gA1' }),
      makeTask({ id: 'tA2', goalId: 'gA2' }),
      makeTask({ id: 'tA3', goalId: 'gA3' }),
      makeTask({ id: 'tB1', goalId: 'gB1' }),
      makeTask({ id: 'tNone', goalId: null }),
    ]);
    const notes = [
      makeNote({ id: 'n1', title: 'N1', sphereId: 'sA', goalId: 'gA2' }),
      makeNote({ id: 'n2', title: 'N2', sphereId: null, goalId: 'gA3' }),
      makeNote({ id: 'n3', title: 'N3', sphereId: 'sB', goalId: 'gB1' }),
      makeNote({ id: 'n4', title: 'N4', sphereId: null, goalId: null }),
    ];
    await repo.putMany('notes', notes);

    await repo.deleteGoalCascade('gA2');
    const snapshot = await repo.loadAll();
    expect(snapshot.goals.map((goal) => goal.id).sort()).toEqual(['gA1', 'gB1']);
    expect(snapshot.measurements.map((m) => m.id).sort()).toEqual(['mA1', 'mB1']);
    expect(snapshot.tasks.map((task) => task.id).sort()).toEqual(['tA1', 'tB1', 'tNone']);
    expect(snapshot.notes.map((note) => note.id).sort()).toEqual(['n1', 'n2', 'n3', 'n4']);
    const byId = new Map(snapshot.notes.map((note) => [note.id, note]));
    expect(byId.get('n1')?.goalId).toBeNull();
    expect(byId.get('n1')?.sphereId).toBe('sA');
    expect(byId.get('n1')?.title).toBe('N1');
    expect(byId.get('n2')?.goalId).toBeNull();
    expect(byId.get('n2')?.sphereId).toBeNull();
    expect(byId.get('n3')).toEqual(notes[2]);
    expect(byId.get('n4')).toEqual(notes[3]);

    const after = await repo.loadAll();
    await repo.deleteGoalCascade('unknown-goal');
    expect(await repo.loadAll()).toEqual(after);
  });

  it('deleteSphereCascade removes sphere, its goal subtrees, measurements, tasks and unlinks notes', async () => {
    const repo = await createEmptyRepo();
    await repo.putMany('spheres', [makeSphere({ id: 'sA' }), makeSphere({ id: 'sB', name: 'B' })]);
    await repo.putMany('goals', [
      makeGoal({ id: 'gA1', sphereId: 'sA' }),
      makeGoal({ id: 'gA2', sphereId: 'sA', parentId: 'gA1', horizon: 'quarter' }),
      makeGoal({ id: 'gB1', sphereId: 'sB' }),
      makeGoal({ id: 'gB2', sphereId: 'sB', parentId: 'gB1', horizon: 'quarter' }),
    ]);
    await repo.putMany('measurements', [
      makeMeasurement({ id: 'mA1', goalId: 'gA1' }),
      makeMeasurement({ id: 'mA2', goalId: 'gA2' }),
      makeMeasurement({ id: 'mB1', goalId: 'gB1' }),
      makeMeasurement({ id: 'mB2', goalId: 'gB2' }),
    ]);
    await repo.putMany('tasks', [
      makeTask({ id: 'tA1', goalId: 'gA1' }),
      makeTask({ id: 'tA2', goalId: 'gA2' }),
      makeTask({ id: 'tB1', goalId: 'gB1' }),
      makeTask({ id: 'tB2', goalId: 'gB2' }),
      makeTask({ id: 'tNone', goalId: null }),
    ]);
    const notes = [
      makeNote({ id: 'nAOnly', title: 'A only', sphereId: 'sA', goalId: null }),
      makeNote({ id: 'nAGoal', title: 'A goal', sphereId: 'sA', goalId: 'gA1' }),
      makeNote({ id: 'nAChild', title: 'A child', sphereId: 'sA', goalId: 'gA2' }),
      makeNote({ id: 'nBGoalA', title: 'B with A goal', sphereId: 'sB', goalId: 'gA2' }),
      makeNote({ id: 'nB', title: 'B', sphereId: 'sB', goalId: 'gB1' }),
      makeNote({ id: 'nNone', title: 'None', sphereId: null, goalId: null }),
    ];
    await repo.putMany('notes', notes);

    await repo.deleteSphereCascade('sA');
    const snapshot = await repo.loadAll();
    expect(snapshot.spheres.map((sphere) => sphere.id)).toEqual(['sB']);
    expect(snapshot.goals.map((goal) => goal.id).sort()).toEqual(['gB1', 'gB2']);
    expect(snapshot.measurements.map((m) => m.id).sort()).toEqual(['mB1', 'mB2']);
    expect(snapshot.tasks.map((task) => task.id).sort()).toEqual(['tB1', 'tB2', 'tNone']);
    expect(snapshot.notes.map((note) => note.id).sort()).toEqual(
      ['nAChild', 'nAGoal', 'nAOnly', 'nB', 'nBGoalA', 'nNone'],
    );
    const byId = new Map(snapshot.notes.map((note) => [note.id, note]));
    expect(byId.get('nAOnly')).toMatchObject({ sphereId: null, goalId: null, title: 'A only' });
    expect(byId.get('nAGoal')).toMatchObject({ sphereId: null, goalId: null });
    expect(byId.get('nAChild')).toMatchObject({ sphereId: null, goalId: null });
    expect(byId.get('nBGoalA')).toMatchObject({ sphereId: 'sB', goalId: null });
    expect(byId.get('nB')).toEqual(notes[4]);
    expect(byId.get('nNone')).toEqual(notes[5]);

    const after = await repo.loadAll();
    await repo.deleteSphereCascade('unknown-sphere');
    expect(await repo.loadAll()).toEqual(after);
  });

  it('deleteHabitCascade deletes habit and strips its marks from habit days', async () => {
    const repo = await createEmptyRepo();
    await repo.putMany('habits', [makeHabit({ id: 'h1', name: 'H1' }), makeHabit({ id: 'h2', name: 'H2' })]);
    const days = [
      makeHabitDay({ date: '2026-01-05', mode: 'minimal', completedHabitIds: ['h1', 'h2'], updatedAt: T1 }),
      makeHabitDay({ date: '2026-01-06', mode: 'standard', completedHabitIds: ['h1'] }),
      makeHabitDay({ date: '2026-01-07', mode: 'intense', completedHabitIds: ['h2'] }),
      makeHabitDay({ date: '2026-01-08', mode: 'standard', completedHabitIds: [] }),
    ];
    await repo.putMany('habitDays', days);

    await repo.deleteHabitCascade('h1');
    const snapshot = await repo.loadAll();
    expect(snapshot.habits.map((habit) => habit.id)).toEqual(['h2']);
    expect(snapshot.habitDays).toHaveLength(4);
    const byDate = new Map(snapshot.habitDays.map((day) => [day.date, day]));
    expect(byDate.get('2026-01-05')).toEqual({
      ...days[0],
      completedHabitIds: ['h2'],
    });
    expect(byDate.get('2026-01-06')).toEqual({
      ...days[1],
      completedHabitIds: [],
    });
    expect(byDate.get('2026-01-07')).toEqual(days[2]);
    expect(byDate.get('2026-01-08')).toEqual(days[3]);

    await repo.deleteHabitCascade('unknown-habit');
    const afterUnknown = await repo.loadAll();
    expect(afterUnknown.habitDays).toEqual(snapshot.habitDays);
    expect(afterUnknown.habits).toEqual(snapshot.habits);
  });
});
