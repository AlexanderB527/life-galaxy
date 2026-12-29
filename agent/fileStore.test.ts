import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SPHERE_PRESETS,
  createBackup,
  createEmptyData,
} from '../src/domain';
import type { DataSnapshot, Sphere } from '../src/domain';
import {
  FileStore,
  createFreshData,
  resolveDataPath,
  writeFileAtomic,
} from './fileStore';

const T0 = '2026-01-01T09:00:00.000Z';
const tempDirs: string[] = [];

async function tempDataPath(fileName = 'life-galaxy.json'): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'life-galaxy-file-'));
  tempDirs.push(dir);
  return path.join(dir, fileName);
}

afterEach(async () => {
  vi.useRealTimers();
  viRestoreEnv();
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

let savedEnv: string | undefined;
let envTouched = false;
function setEnv(value: string | undefined): void {
  if (!envTouched) {
    savedEnv = process.env.LIFE_GALAXY_DATA;
    envTouched = true;
  }
  if (value === undefined) delete process.env.LIFE_GALAXY_DATA;
  else process.env.LIFE_GALAXY_DATA = value;
}
function viRestoreEnv(): void {
  if (!envTouched) return;
  if (savedEnv === undefined) delete process.env.LIFE_GALAXY_DATA;
  else process.env.LIFE_GALAXY_DATA = savedEnv;
  envTouched = false;
}

function makeSphere(overrides: Partial<Sphere> = {}): Sphere {
  return {
    id: 's1',
    name: 'Своя сфера',
    description: '',
    color: '#1FAF5B',
    patternIndex: 0,
    archived: false,
    createdAt: T0,
    updatedAt: T0,
    ...overrides,
  };
}

describe('resolveDataPath', () => {
  it('uses LIFE_GALAXY_DATA when set and falls back to repo data path', () => {
    const envPath = path.join(os.tmpdir(), 'custom-agent-data.json');
    expect(resolveDataPath({ LIFE_GALAXY_DATA: envPath })).toBe(path.resolve(envPath));
    const fallback = resolveDataPath({});
    expect(fallback.endsWith(path.join('data', 'life-galaxy.json'))).toBe(true);
    expect(resolveDataPath({ LIFE_GALAXY_DATA: '   ' })).toBe(fallback);
  });

  it('FileStore reads LIFE_GALAXY_DATA from env by default', async () => {
    const dataPath = await tempDataPath();
    setEnv(dataPath);
    const store = new FileStore();
    expect(store.dataPath).toBe(path.resolve(dataPath));
    const data = await store.read();
    expect(data.spheres).toHaveLength(6);
    const text = await readFile(dataPath, 'utf8');
    expect(JSON.parse(text).format).toBe('life-galaxy-backup');
  });
});

describe('FileStore fresh profile', () => {
  it('creates a valid Backup file with 6 seeded spheres when the file is missing', async () => {
    const dataPath = await tempDataPath();
    const store = new FileStore({ dataPath });
    const backup = await store.readBackup();

    expect(backup.format).toBe('life-galaxy-backup');
    expect(backup.schemaVersion).toBe(1);
    expect(Number.isNaN(Date.parse(backup.exportedAt))).toBe(false);
    expect(backup.data.spheres).toHaveLength(6);
    for (const preset of DEFAULT_SPHERE_PRESETS) {
      const sphere = backup.data.spheres.find((item) => item.name === preset.name);
      expect(sphere).toBeDefined();
      expect(sphere?.description).toBe(preset.description);
      expect(sphere?.color).toBe(preset.color);
      expect(sphere?.patternIndex).toBe(preset.patternIndex);
      expect(sphere?.archived).toBe(false);
    }
    expect(backup.data.goals).toEqual([]);
    expect(backup.data.measurements).toEqual([]);
    expect(backup.data.tasks).toEqual([]);
    expect(backup.data.habits).toEqual([]);
    expect(backup.data.habitDays).toEqual([]);
    expect(backup.data.notes).toEqual([]);

    const rawText = await readFile(dataPath, 'utf8');
    expect(rawText).toContain('\n  ');
    const rawJson = JSON.parse(rawText);
    expect(rawJson.format).toBe('life-galaxy-backup');
    expect(rawJson.data.spheres).toHaveLength(6);

    const files = await readdir(path.dirname(dataPath));
    expect(files).toEqual([path.basename(dataPath)]);
  });

  it('re-reads the file on every call (no stale cache) and uses separate paths independently', async () => {
    const pathA = await tempDataPath('a.json');
    const pathB = await tempDataPath('b.json');
    const storeA = new FileStore({ dataPath: pathA });
    const storeB = new FileStore({ dataPath: pathB });
    const dataA = await storeA.read();
    const dataB = await storeB.read();
    expect(new Set(dataA.spheres.map((s) => s.id))).not.toEqual(
      new Set(dataB.spheres.map((s) => s.id)),
    );

    const external = await storeA.readBackup();
    external.data.spheres.push(makeSphere({ id: 'external-1', name: 'Внешняя' }));
    await writeFileAtomic(pathA, `${JSON.stringify(external, null, 2)}\n`);
    const fresh = await storeA.read();
    expect(fresh.spheres.some((sphere) => sphere.id === 'external-1')).toBe(true);
    expect((await storeB.read()).spheres.some((sphere) => sphere.id === 'external-1')).toBe(false);
  });
});

describe('FileStore validation and atomicity', () => {
  it('rejects invalid JSON or invalid backup on disk without modifying the file', async () => {
    const dataPath = await tempDataPath();
    await writeFile(dataPath, '{ broken json', 'utf8');
    const store = new FileStore({ dataPath });
    await expect(store.read()).rejects.toThrow(/JSON/i);
    expect(await readFile(dataPath, 'utf8')).toBe('{ broken json');

    const invalidShape = JSON.stringify({ format: 'wrong', schemaVersion: 1, exportedAt: T0, data: {} });
    await writeFile(dataPath, invalidShape, 'utf8');
    await expect(store.read()).rejects.toThrow(/проверку|формат/i);
    expect(await readFile(dataPath, 'utf8')).toBe(invalidShape);

    const brokenRef = createBackup(createEmptyData(), T0);
    brokenRef.data.spheres = [makeSphere()];
    brokenRef.data.goals = [
      {
        id: 'g1',
        sphereId: 'missing',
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
      },
    ];
    const brokenText = `${JSON.stringify(brokenRef, null, 2)}\n`;
    await writeFile(dataPath, brokenText, 'utf8');
    await expect(store.read()).rejects.toThrow(/несуществующую сферу/i);
    expect(await readFile(dataPath, 'utf8')).toBe(brokenText);
  });

  it('mutate leaves the file untouched when validation fails or the mutator throws', async () => {
    const dataPath = await tempDataPath();
    const store = new FileStore({ dataPath });
    await store.ensureFile();
    const before = await readFile(dataPath, 'utf8');

    await expect(
      store.mutate((data) => {
        data.spheres.push(makeSphere({ id: 's2' }));
        data.tasks.push({
          id: 't-bad',
          title: 'Задача',
          description: '',
          date: '2026-01-10',
          goalId: null,
          sphereId: 'missing-sphere',
          status: 'planned',
          history: [],
          createdAt: T0,
          updatedAt: T0,
        });
      }),
    ).rejects.toThrow(/сферу/i);
    expect(await readFile(dataPath, 'utf8')).toBe(before);

    await expect(
      store.mutate((data) => {
        data.spheres.push(makeSphere({ id: 's3' }));
        throw new Error('сбой посреди изменения');
      }),
    ).rejects.toThrow('сбой посреди изменения');
    expect(await readFile(dataPath, 'utf8')).toBe(before);
    expect((await readdir(path.dirname(dataPath))).length).toBe(1);
  });

  it('mutate writes validated changes atomically and updates exportedAt', async () => {
    const dataPath = await tempDataPath();
    const store = new FileStore({ dataPath });
    const initial = await store.readBackup();
    const laterIso = new Date(Date.parse(initial.exportedAt) + 60_000).toISOString();
    try {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(new Date(laterIso));

      const created = await store.mutate((data) => {
        const sphere = makeSphere({ id: 's-added', name: 'Добавленная' });
        data.spheres.push(sphere);
        return sphere;
      });
      expect(created.id).toBe('s-added');
      const after = await store.readBackup();
      expect(after.exportedAt).toBe(laterIso);
      expect(after.exportedAt).not.toBe(initial.exportedAt);
      expect(after.data.spheres).toHaveLength(7);
      expect(after.data.spheres.some((s) => s.id === 's-added')).toBe(true);
      expect((await readdir(path.dirname(dataPath))).length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('replace validates and atomically replaces state, or throws without changing the file', async () => {
    const dataPath = await tempDataPath();
    const store = new FileStore({ dataPath });
    await store.ensureFile();
    const before = await readFile(dataPath, 'utf8');

    const replacement: DataSnapshot = createFreshData();
    replacement.spheres = [makeSphere({ id: 'only', name: 'Единственная' })];
    const backup = createBackup(replacement, T0);
    const data = await store.replace(backup);
    expect(data.spheres).toEqual(replacement.spheres);
    expect(await store.read()).toEqual(replacement);

    const replacedText = await readFile(dataPath, 'utf8');
    await expect(store.replace({ format: 'nope' })).rejects.toThrow();
    expect(await readFile(dataPath, 'utf8')).toBe(replacedText);

    const invalid = createBackup(createEmptyData(), T0);
    invalid.data.tasks = [
      {
        id: 't1',
        title: 'T',
        description: '',
        date: '2026-01-10',
        goalId: 'missing',
        status: 'planned',
        history: [],
        createdAt: T0,
        updatedAt: T0,
      },
    ];
    await expect(store.replace(invalid)).rejects.toThrow(/цель/i);
    expect(await readFile(dataPath, 'utf8')).toBe(replacedText);
    expect(before).not.toBe(replacedText);
  });
});

describe('writeFileAtomic', () => {
  it('creates missing directories and replaces existing content without temp leftovers', async () => {
    const base = await tempDataPath();
    const nested = path.join(path.dirname(base), 'nested', 'deep', 'data.json');
    await writeFileAtomic(nested, 'one');
    expect(await readFile(nested, 'utf8')).toBe('one');
    await writeFileAtomic(nested, 'two');
    expect(await readFile(nested, 'utf8')).toBe('two');
    const files = await readdir(path.dirname(nested));
    expect(files).toEqual(['data.json']);
  });
});
