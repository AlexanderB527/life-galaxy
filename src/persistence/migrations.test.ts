import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SPHERE_PRESETS } from '../domain';
import type { Goal, Note, Sphere, Task } from '../domain';
import { createRepository } from './repository';

const T0 = '2026-01-01T09:00:00.000Z';

const V1_DEFAULTS: Array<{ name: string; color: string; patternIndex: number }> = [
  { name: 'Карьера', color: '#80b7ff', patternIndex: 0 },
  { name: 'Здоровье', color: '#83d6ae', patternIndex: 1 },
  { name: 'Финансы', color: '#e6c17d', patternIndex: 2 },
  { name: 'Английский', color: '#b7a0ff', patternIndex: 3 },
  { name: 'Отношения', color: '#efa1c2', patternIndex: 4 },
  { name: 'Досуг', color: '#7dd5e6', patternIndex: 5 },
  { name: 'Гармония', color: '#b2c7a6', patternIndex: 6 },
];

const V2_DEFAULTS: Array<{
  name: string;
  description: string;
  color: string;
  patternIndex: number;
}> = [
  {
    name: 'Здоровье',
    description: 'Энергия, самочувствие, оздоровление',
    color: '#1FAF5B',
    patternIndex: 0,
  },
  {
    name: 'Финансы',
    description: 'Доходы, расходы, активы, пассивы и т.д.',
    color: '#6A2C91',
    patternIndex: 1,
  },
  {
    name: 'Карьера',
    description: 'Навыки, место работы, карьерный рост',
    color: '#F51B23',
    patternIndex: 2,
  },
  {
    name: 'Личностный рост',
    description: 'Личностное развитие, реализация потенциала',
    color: '#8FD94F',
    patternIndex: 3,
  },
  {
    name: 'Духовность',
    description: 'Душевное состояние, эмоции и пр.',
    color: '#35B6F2',
    patternIndex: 4,
  },
  {
    name: 'Отдых',
    description: 'Хобби, путешествия, чтение книг, развлечения, сон',
    color: '#CBC3A4',
    patternIndex: 5,
  },
  {
    name: 'Отношения',
    description: 'Отношения с партнёром',
    color: '#B0127A',
    patternIndex: 6,
  },
  {
    name: 'Семья',
    description: 'Дети, родители, родственники, близкие друзья',
    color: '#F2E735',
    patternIndex: 7,
  },
];

let counter = 0;
function uniqueDbName(): string {
  counter += 1;
  return `life-galaxy-mig-${Date.now()}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeV1Spheres(): Sphere[] {
  return V1_DEFAULTS.map((preset, index) => ({
    id: `v1-${index}`,
    name: preset.name,
    description: '',
    color: preset.color,
    patternIndex: preset.patternIndex,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
  }));
}

function makeV2Spheres(): Sphere[] {
  return V2_DEFAULTS.map((preset, index) => ({
    id: `v2-${index}`,
    name: preset.name,
    description: preset.description,
    color: preset.color,
    patternIndex: preset.patternIndex,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
  }));
}

function makeGoal(sphereId: string): Goal {
  return {
    id: 'g1',
    sphereId,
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
  };
}

function makeNote(sphereId: string | null): Note {
  return {
    id: 'n1',
    title: 'Заметка',
    body: 'Текст',
    sphereId,
    goalId: null,
    createdAt: T0,
    updatedAt: T0,
  };
}

function makeTask(sphereId: string | null): Task {
  return {
    id: 't1',
    title: 'Задача',
    description: '',
    date: '2026-01-10',
    goalId: null,
    sphereId,
    status: 'planned',
    history: [],
    createdAt: T0,
    updatedAt: T0,
  };
}

async function seedLegacyDb(
  dbName: string,
  version: 1 | 2 | 3,
  options: {
    spheres: Sphere[];
    goals?: Goal[];
    notes?: Note[];
    tasks?: Task[];
  },
): Promise<void> {
  const db = await openDB(dbName, version, {
    upgrade(db) {
      db.createObjectStore('spheres', { keyPath: 'id' });
      db.createObjectStore('goals', { keyPath: 'id' });
      db.createObjectStore('measurements', { keyPath: 'id' });
      db.createObjectStore('tasks', { keyPath: 'id' });
      db.createObjectStore('habits', { keyPath: 'id' });
      db.createObjectStore('habitDays', { keyPath: 'date' });
      db.createObjectStore('notes', { keyPath: 'id' });
      db.createObjectStore('meta');
    },
  });
  const tx = db.transaction(['spheres', 'goals', 'notes', 'tasks', 'meta'], 'readwrite');
  for (const sphere of options.spheres) {
    await tx.objectStore('spheres').put(sphere);
  }
  for (const goal of options.goals ?? []) {
    await tx.objectStore('goals').put(goal);
  }
  for (const note of options.notes ?? []) {
    await tx.objectStore('notes').put(note);
  }
  for (const task of options.tasks ?? []) {
    await tx.objectStore('tasks').put(task);
  }
  await tx.objectStore('meta').put(true, 'seeded');
  await tx.objectStore('meta').put(version, 'schemaVersion');
  await tx.done;
  db.close();
}

function expectNewSixSpheres(spheres: Sphere[]): void {
  expect(spheres).toHaveLength(6);
  expect(spheres.some((sphere) => sphere.id.startsWith('v1-'))).toBe(false);
  expect(spheres.some((sphere) => sphere.id.startsWith('v2-'))).toBe(false);
  for (const preset of DEFAULT_SPHERE_PRESETS) {
    const sphere = spheres.find((item) => item.name === preset.name);
    expect(sphere).toBeDefined();
    expect(sphere?.description).toBe(preset.description);
    expect(sphere?.color).toBe(preset.color);
    expect(sphere?.patternIndex).toBe(preset.patternIndex);
    expect(sphere?.archived).toBe(false);
    expect(Number.isNaN(Date.parse(sphere?.createdAt ?? ''))).toBe(false);
  }
  expect(spheres.some((sphere) => sphere.name === 'Духовность')).toBe(false);
  expect(spheres.some((sphere) => sphere.name === 'Финансы')).toBe(false);
  expect(spheres.some((sphere) => sphere.name === 'Карьера')).toBe(false);
  expect(spheres.some((sphere) => sphere.name === 'Карьера и финансы')).toBe(true);
}

function expectSpheresUnchanged(actual: Sphere[], expected: Sphere[]): void {
  expect(actual).toHaveLength(expected.length);
  const stored = new Map(actual.map((sphere) => [sphere.id, sphere]));
  for (const sphere of expected) {
    expect(stored.get(sphere.id)).toEqual(sphere);
  }
}

describe('IndexedDB v2 -> v3 migration (6 v1.5 default spheres)', () => {
  it('replaces untouched v1.3 8 defaults with the new 6 presets', async () => {
    const dbName = uniqueDbName();
    await seedLegacyDb(dbName, 2, { spheres: makeV2Spheres() });

    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expectNewSixSpheres(snapshot.spheres);

    const raw = await openDB(dbName);
    expect(await raw.get('meta', 'schemaVersion')).toBe(4);
    expect(await raw.get('meta', 'seeded')).toBe(true);
    raw.close();

    const reopened = await createRepository({ dbName });
    expect((await reopened.loadAll()).spheres).toHaveLength(6);
  });

  it('leaves customized or extended v2 sphere sets untouched', async () => {
    const cases: Array<{ label: string; build: () => Sphere[] }> = [
      {
        label: 'renamed sphere',
        build: () => {
          const spheres = makeV2Spheres();
          spheres[0] = { ...spheres[0], name: 'Моё здоровье' };
          return spheres;
        },
      },
      {
        label: 'changed description',
        build: () => {
          const spheres = makeV2Spheres();
          spheres[1] = { ...spheres[1], description: 'Своё описание' };
          return spheres;
        },
      },
      {
        label: 'changed patternIndex',
        build: () => {
          const spheres = makeV2Spheres();
          spheres[2] = { ...spheres[2], patternIndex: 4 };
          return spheres;
        },
      },
      {
        label: 'archived sphere',
        build: () => {
          const spheres = makeV2Spheres();
          spheres[3] = { ...spheres[3], archived: true };
          return spheres;
        },
      },
      {
        label: 'changed color',
        build: () => {
          const spheres = makeV2Spheres();
          spheres[4] = { ...spheres[4], color: '#000000' };
          return spheres;
        },
      },
      {
        label: 'extra custom sphere',
        build: () => [
          ...makeV2Spheres(),
          {
            id: 'custom-1',
            name: 'Моя сфера',
            description: '',
            color: '#123456',
            patternIndex: 0,
            archived: false,
            createdAt: T0,
            updatedAt: T0,
          },
        ],
      },
    ];

    for (const testCase of cases) {
      const dbName = uniqueDbName();
      const spheres = testCase.build();
      await seedLegacyDb(dbName, 2, { spheres });

      const repo = await createRepository({ dbName });
      const snapshot = await repo.loadAll();
      expectSpheresUnchanged(snapshot.spheres, spheres);

      const raw = await openDB(dbName);
      expect(await raw.get('meta', 'schemaVersion'), testCase.label).toBe(4);
      raw.close();
    }
  });

  it('does not replace v2 defaults when goals, notes or tasks reference them', async () => {
    const cases: Array<{
      label: string;
      extra: { goals?: Goal[]; notes?: Note[]; tasks?: Task[] };
    }> = [
      { label: 'goal', extra: { goals: [makeGoal('v2-0')] } },
      { label: 'note', extra: { notes: [makeNote('v2-3')] } },
      { label: 'task', extra: { tasks: [makeTask('v2-5')] } },
    ];
    for (const testCase of cases) {
      const dbName = uniqueDbName();
      const spheres = makeV2Spheres();
      await seedLegacyDb(dbName, 2, { spheres, ...testCase.extra });

      const repo = await createRepository({ dbName });
      const snapshot = await repo.loadAll();
      expectSpheresUnchanged(snapshot.spheres, spheres);
      if (testCase.extra.goals) expect(snapshot.goals).toEqual(testCase.extra.goals);
      if (testCase.extra.notes) expect(snapshot.notes).toEqual(testCase.extra.notes);
      if (testCase.extra.tasks) expect(snapshot.tasks).toEqual(testCase.extra.tasks);

      const raw = await openDB(dbName);
      expect(await raw.get('meta', 'schemaVersion'), testCase.label).toBe(4);
      raw.close();
    }
  });
});

describe('IndexedDB v1 -> v3 sequential migration', () => {
  it('migrates untouched legacy v1 7 defaults through v2 to the new 6 presets', async () => {
    const dbName = uniqueDbName();
    await seedLegacyDb(dbName, 1, { spheres: makeV1Spheres() });

    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expectNewSixSpheres(snapshot.spheres);

    const raw = await openDB(dbName);
    expect(await raw.get('meta', 'schemaVersion')).toBe(4);
    expect(await raw.get('meta', 'seeded')).toBe(true);
    raw.close();
  });

  it('leaves customized v1 sphere sets untouched', async () => {
    const cases: Array<{ label: string; build: () => Sphere[] }> = [
      {
        label: 'renamed sphere',
        build: () => {
          const spheres = makeV1Spheres();
          spheres[0] = { ...spheres[0], name: 'Моя карьера' };
          return spheres;
        },
      },
      {
        label: 'non-empty description',
        build: () => {
          const spheres = makeV1Spheres();
          spheres[1] = { ...spheres[1], description: 'Своё описание' };
          return spheres;
        },
      },
      {
        label: 'archived sphere',
        build: () => {
          const spheres = makeV1Spheres();
          spheres[2] = { ...spheres[2], archived: true };
          return spheres;
        },
      },
      {
        label: 'changed color',
        build: () => {
          const spheres = makeV1Spheres();
          spheres[3] = { ...spheres[3], color: '#000000' };
          return spheres;
        },
      },
      {
        label: 'extra custom sphere',
        build: () => [
          ...makeV1Spheres(),
          {
            id: 'custom-1',
            name: 'Моя сфера',
            description: '',
            color: '#123456',
            patternIndex: 0,
            archived: false,
            createdAt: T0,
            updatedAt: T0,
          },
        ],
      },
    ];

    for (const testCase of cases) {
      const dbName = uniqueDbName();
      const spheres = testCase.build();
      await seedLegacyDb(dbName, 1, { spheres });

      const repo = await createRepository({ dbName });
      const snapshot = await repo.loadAll();
      expectSpheresUnchanged(snapshot.spheres, spheres);

      const raw = await openDB(dbName);
      expect(await raw.get('meta', 'schemaVersion'), testCase.label).toBe(4);
      raw.close();
    }
  });

  it('does not migrate v1 spheres when goals or notes reference them', async () => {
    const goalDb = uniqueDbName();
    const spheresWithGoal = makeV1Spheres();
    const goal = makeGoal('v1-0');
    await seedLegacyDb(goalDb, 1, { spheres: spheresWithGoal, goals: [goal] });
    const goalRepo = await createRepository({ dbName: goalDb });
    const goalSnapshot = await goalRepo.loadAll();
    expectSpheresUnchanged(goalSnapshot.spheres, spheresWithGoal);
    expect(goalSnapshot.goals).toEqual([goal]);

    const noteDb = uniqueDbName();
    const spheresWithNote = makeV1Spheres();
    const note = makeNote('v1-3');
    await seedLegacyDb(noteDb, 1, { spheres: spheresWithNote, notes: [note] });
    const noteRepo = await createRepository({ dbName: noteDb });
    const noteSnapshot = await noteRepo.loadAll();
    expectSpheresUnchanged(noteSnapshot.spheres, spheresWithNote);
    expect(noteSnapshot.notes).toEqual([note]);
  });

  it('migrates v1 defaults through v2 to 6 when notes have no sphere link', async () => {
    const dbName = uniqueDbName();
    const note = makeNote(null);
    await seedLegacyDb(dbName, 1, { spheres: makeV1Spheres(), notes: [note] });

    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expectNewSixSpheres(snapshot.spheres);
    expect(snapshot.notes).toEqual([note]);
  });
});


it('opens an existing v3 profile and round-trips v1 and v2 backups', async () => {
  const dbName = `reviews-v3-${crypto.randomUUID()}`;
  const spheres = makeV1Spheres();
  const note = makeNote(spheres[0].id);
  const parent = { ...makeGoal(spheres[0].id), id: 'legacy-parent', horizon: 'year' as const };
  const child = {
    ...makeGoal(spheres[1].id),
    id: 'legacy-child',
    horizon: 'quarter' as const,
    parentId: parent.id,
  };
  await seedLegacyDb(dbName, 3, { spheres, goals: [parent, child], notes: [note] });
  const repo = await createRepository({ dbName });
  const legacy = await repo.exportBackup();
  expect(legacy.schemaVersion).toBe(1);
  expect(legacy.data.notes).toEqual([note]);
  expect(legacy.data.goals).toEqual([child, parent]);
  const sameHorizon = { ...child, horizon: parent.horizon };
  await repo.put('goals', sameHorizon);
  expect(legacy.data.spheres.map((sphere) => sphere.id).sort()).toEqual(
    spheres.map((sphere) => sphere.id).sort(),
  );

  const review = {
    id: 'quarter-review',
    periodStart: '2026-01-01',
    asOf: '2026-03-31',
    createdAt: T0,
    conclusion: 'Продолжить измерения',
    facts: ['Цель · 25%'],
  };
  await repo.put('reviews', review);
  const expanded = await repo.exportBackup();
  expect(expanded.schemaVersion).toBe(2);
  expect(expanded.data.goals).toEqual([sameHorizon, parent]);
  const sameHorizonV1 = { ...legacy, data: { ...legacy.data, goals: [sameHorizon, parent] } };

  await expect(repo.importBackup(legacy, true)).rejects.toThrow('явный импорт');
  const invalid = { ...expanded, data: { ...expanded.data, reviews: [review, review] } };
  await expect(repo.importBackup(invalid)).rejects.toThrow('дублирующийся');
  expect((await repo.loadAll()).reviews).toEqual([review]);

  expect(await repo.importBackup(legacy)).toEqual(legacy.data);
  expect(await repo.importBackup(sameHorizonV1)).toEqual(sameHorizonV1.data);
  expect(await repo.importBackup(expanded)).toEqual(expanded.data);
});
