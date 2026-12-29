import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SPHERE_PRESETS } from '../domain';
import type { Goal, Note, Sphere } from '../domain';
import { createRepository } from './repository';

const T0 = '2026-01-01T09:00:00.000Z';

const OLD_DEFAULTS: Array<{ name: string; color: string; patternIndex: number }> = [
  { name: 'Карьера', color: '#80b7ff', patternIndex: 0 },
  { name: 'Здоровье', color: '#83d6ae', patternIndex: 1 },
  { name: 'Финансы', color: '#e6c17d', patternIndex: 2 },
  { name: 'Английский', color: '#b7a0ff', patternIndex: 3 },
  { name: 'Отношения', color: '#efa1c2', patternIndex: 4 },
  { name: 'Досуг', color: '#7dd5e6', patternIndex: 5 },
  { name: 'Гармония', color: '#b2c7a6', patternIndex: 6 },
];

let counter = 0;
function uniqueDbName(): string {
  counter += 1;
  return `life-galaxy-mig-${Date.now()}-${counter}-${Math.random().toString(36).slice(2, 8)}`;
}

function makeOldSpheres(): Sphere[] {
  return OLD_DEFAULTS.map((preset, index) => ({
    id: `old-${index}`,
    name: preset.name,
    description: '',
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

async function seedLegacyV1(
  dbName: string,
  options: { spheres: Sphere[]; goals?: Goal[]; notes?: Note[] },
): Promise<void> {
  const db = await openDB(dbName, 1, {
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
  const tx = db.transaction(['spheres', 'goals', 'notes', 'meta'], 'readwrite');
  for (const sphere of options.spheres) {
    await tx.objectStore('spheres').put(sphere);
  }
  for (const goal of options.goals ?? []) {
    await tx.objectStore('goals').put(goal);
  }
  for (const note of options.notes ?? []) {
    await tx.objectStore('notes').put(note);
  }
  await tx.objectStore('meta').put(true, 'seeded');
  await tx.objectStore('meta').put(1, 'schemaVersion');
  await tx.done;
  db.close();
}

describe('IndexedDB v1 -> v2 migration (Life Wheel defaults)', () => {
  it('replaces untouched legacy 7 defaults with the new 8 default spheres', async () => {
    const dbName = uniqueDbName();
    await seedLegacyV1(dbName, { spheres: makeOldSpheres() });

    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expect(snapshot.spheres).toHaveLength(8);
    expect(snapshot.spheres.some((sphere) => sphere.id.startsWith('old-'))).toBe(false);

    for (const preset of DEFAULT_SPHERE_PRESETS) {
      const sphere = snapshot.spheres.find((item) => item.name === preset.name);
      expect(sphere).toBeDefined();
      expect(sphere?.description).toBe(preset.description);
      expect(sphere?.color).toBe(preset.color);
      expect(sphere?.patternIndex).toBe(preset.patternIndex);
      expect(sphere?.archived).toBe(false);
      expect(Number.isNaN(Date.parse(sphere?.createdAt ?? ''))).toBe(false);
    }

    const raw = await openDB(dbName);
    expect(await raw.get('meta', 'schemaVersion')).toBe(2);
    expect(await raw.get('meta', 'seeded')).toBe(true);
    raw.close();

    const reopened = await createRepository({ dbName });
    expect((await reopened.loadAll()).spheres).toHaveLength(8);
  });

  it('leaves customized or extended sphere sets untouched', async () => {
    const cases: Array<{ label: string; build: () => Sphere[] }> = [
      {
        label: 'renamed sphere',
        build: () => {
          const spheres = makeOldSpheres();
          spheres[0] = { ...spheres[0], name: 'Моя карьера' };
          return spheres;
        },
      },
      {
        label: 'non-empty description',
        build: () => {
          const spheres = makeOldSpheres();
          spheres[1] = { ...spheres[1], description: 'Своё описание' };
          return spheres;
        },
      },
      {
        label: 'archived sphere',
        build: () => {
          const spheres = makeOldSpheres();
          spheres[2] = { ...spheres[2], archived: true };
          return spheres;
        },
      },
      {
        label: 'changed color',
        build: () => {
          const spheres = makeOldSpheres();
          spheres[3] = { ...spheres[3], color: '#000000' };
          return spheres;
        },
      },
      {
        label: 'extra custom sphere',
        build: () => [
          ...makeOldSpheres(),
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
      await seedLegacyV1(dbName, { spheres });

      const repo = await createRepository({ dbName });
      const snapshot = await repo.loadAll();
      expect(snapshot.spheres, testCase.label).toHaveLength(spheres.length);
      const stored = new Map(snapshot.spheres.map((sphere) => [sphere.id, sphere]));
      for (const sphere of spheres) {
        expect(stored.get(sphere.id), testCase.label).toEqual(sphere);
      }

      const raw = await openDB(dbName);
      expect(await raw.get('meta', 'schemaVersion'), testCase.label).toBe(2);
      raw.close();
    }
  });

  it('does not migrate when goals reference legacy spheres', async () => {
    const dbName = uniqueDbName();
    const spheres = makeOldSpheres();
    const goal = makeGoal('old-0');
    await seedLegacyV1(dbName, { spheres, goals: [goal] });

    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expect(snapshot.spheres).toHaveLength(7);
    expect(new Set(snapshot.spheres.map((sphere) => sphere.id))).toEqual(
      new Set(spheres.map((sphere) => sphere.id)),
    );
    expect(snapshot.goals).toEqual([goal]);
  });

  it('does not migrate when notes reference legacy spheres', async () => {
    const dbName = uniqueDbName();
    const spheres = makeOldSpheres();
    const note = makeNote('old-3');
    await seedLegacyV1(dbName, { spheres, notes: [note] });

    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expect(snapshot.spheres).toHaveLength(7);
    expect(new Set(snapshot.spheres.map((sphere) => sphere.id))).toEqual(
      new Set(spheres.map((sphere) => sphere.id)),
    );
    expect(snapshot.notes).toEqual([note]);
  });

  it('still migrates when a note has no sphere link', async () => {
    const dbName = uniqueDbName();
    const spheres = makeOldSpheres();
    const note = makeNote(null);
    await seedLegacyV1(dbName, { spheres, notes: [note] });

    const repo = await createRepository({ dbName });
    const snapshot = await repo.loadAll();
    expect(snapshot.spheres).toHaveLength(8);
    expect(snapshot.spheres.some((sphere) => sphere.name === 'Здоровье')).toBe(true);
    expect(snapshot.notes).toEqual([note]);
  });
});
