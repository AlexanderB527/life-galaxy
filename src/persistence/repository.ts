import { openDB, type IDBPDatabase } from 'idb';
import {
  createBackup,
  goalSubtreeIds,
  newId,
  nowIso,
  validateBackup,
  DEFAULT_SPHERE_PRESETS,
  SCHEMA_VERSION,
} from '../domain';
import type {
  Backup,
  CollectionItem,
  CollectionName,
  DataSnapshot,
  Goal,
  HabitDay,
  ID,
  Measurement,
  Note,
  Task,
} from '../domain/types';
import { createTabSyncSender, registerTabSyncSource } from './tabSync';

export interface RepositoryOptions {
  /** Override IndexedDB database name (tests). */
  dbName?: string;
}

export interface Repository {
  loadAll(): Promise<DataSnapshot>;
  put<K extends CollectionName>(collection: K, item: CollectionItem<K>): Promise<void>;
  putMany<K extends CollectionName>(collection: K, items: CollectionItem<K>[]): Promise<void>;
  remove(collection: CollectionName, id: ID): Promise<void>;
  exportBackup(): Promise<Backup>;
  /** Validates and atomically replaces all data. Throws Error with a readable message; on failure existing data stays untouched. */
  importBackup(raw: unknown): Promise<DataSnapshot>;
  /** Deletes goal, all descendant goals, their measurements and linked tasks; unlinks notes. */
  deleteGoalCascade(goalId: ID): Promise<void>;
  /** Deletes sphere, all its goals (cascade), their measurements/tasks; unlinks notes. */
  deleteSphereCascade(sphereId: ID): Promise<void>;
  /** Deletes habit and removes its marks from habit days. */
  deleteHabitCascade(habitId: ID): Promise<void>;
}

const DEFAULT_DB_NAME = 'life-galaxy';
const DB_VERSION = 1;
const COLLECTIONS = [
  'spheres',
  'goals',
  'measurements',
  'tasks',
  'habits',
  'habitDays',
  'notes',
] as const;

async function ensureSeeded(db: IDBPDatabase): Promise<void> {
  const seeded = await db.get('meta', 'seeded');
  if (seeded) return;
  const tx = db.transaction(['spheres', 'meta'], 'readwrite');
  const meta = tx.objectStore('meta');
  if (!(await meta.get('seeded'))) {
    const now = nowIso();
    const spheres = tx.objectStore('spheres');
    for (const preset of DEFAULT_SPHERE_PRESETS) {
      await spheres.put({
        ...preset,
        id: newId(),
        description: '',
        archived: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    await meta.put(true, 'seeded');
    await meta.put(SCHEMA_VERSION, 'schemaVersion');
  }
  await tx.done;
}

async function loadAll(db: IDBPDatabase): Promise<DataSnapshot> {
  const tx = db.transaction([...COLLECTIONS], 'readonly');
  const [spheres, goals, measurements, tasks, habits, habitDays, notes] = await Promise.all([
    tx.objectStore('spheres').getAll(),
    tx.objectStore('goals').getAll(),
    tx.objectStore('measurements').getAll(),
    tx.objectStore('tasks').getAll(),
    tx.objectStore('habits').getAll(),
    tx.objectStore('habitDays').getAll(),
    tx.objectStore('notes').getAll(),
  ]);
  await tx.done;
  return { spheres, goals, measurements, tasks, habits, habitDays, notes };
}

async function put<K extends CollectionName>(
  db: IDBPDatabase,
  collection: K,
  item: CollectionItem<K>,
): Promise<void> {
  await db.put(collection, item);
}

async function putMany<K extends CollectionName>(
  db: IDBPDatabase,
  collection: K,
  items: CollectionItem<K>[],
): Promise<void> {
  if (items.length === 0) return;
  const tx = db.transaction(collection, 'readwrite');
  const store = tx.objectStore(collection);
  for (const item of items) {
    await store.put(item);
  }
  await tx.done;
}

async function remove(db: IDBPDatabase, collection: CollectionName, id: ID): Promise<void> {
  await db.delete(collection, id);
}

async function exportBackup(db: IDBPDatabase): Promise<Backup> {
  return createBackup(await loadAll(db));
}

async function importBackup(db: IDBPDatabase, raw: unknown): Promise<DataSnapshot> {
  const validation = validateBackup(raw);
  if (!validation.ok) {
    throw new Error(validation.errors.join('; '));
  }
  const data = validation.backup.data;
  const tx = db.transaction([...COLLECTIONS, 'meta'], 'readwrite');
  // Mark tx.done as handled so aborting a failed import does not surface as an unhandled rejection.
  tx.done.catch(() => undefined);
  try {
    for (const collection of COLLECTIONS) {
      const store = tx.objectStore(collection);
      await store.clear();
      for (const item of data[collection]) {
        await store.put(item);
      }
    }
    await tx.objectStore('meta').put(true, 'seeded');
    await tx.objectStore('meta').put(SCHEMA_VERSION, 'schemaVersion');
    await tx.done;
  } catch (error) {
    try {
      tx.abort();
    } catch {
      // The transaction has already been aborted or finished.
    }
    throw error;
  }
  return loadAll(db);
}

async function deleteGoalCascade(db: IDBPDatabase, goalId: ID): Promise<void> {
  const tx = db.transaction(['goals', 'measurements', 'tasks', 'notes'], 'readwrite');
  const goalsStore = tx.objectStore('goals');
  const goals: Goal[] = await goalsStore.getAll();
  const ids = goalSubtreeIds(goals, goalId);
  if (ids.length === 0) {
    await tx.done;
    return;
  }
  const idSet = new Set(ids);
  for (const id of ids) {
    await goalsStore.delete(id);
  }
  const measurements: Measurement[] = await tx.objectStore('measurements').getAll();
  for (const measurement of measurements) {
    if (idSet.has(measurement.goalId)) {
      await tx.objectStore('measurements').delete(measurement.id);
    }
  }
  const tasks: Task[] = await tx.objectStore('tasks').getAll();
  for (const task of tasks) {
    if (task.goalId !== null && idSet.has(task.goalId)) {
      await tx.objectStore('tasks').delete(task.id);
    }
  }
  const notes: Note[] = await tx.objectStore('notes').getAll();
  for (const note of notes) {
    if (note.goalId !== null && idSet.has(note.goalId)) {
      await tx.objectStore('notes').put({ ...note, goalId: null });
    }
  }
  await tx.done;
}

async function deleteSphereCascade(db: IDBPDatabase, sphereId: ID): Promise<void> {
  const tx = db.transaction(['spheres', 'goals', 'measurements', 'tasks', 'notes'], 'readwrite');
  const goalsStore = tx.objectStore('goals');
  const goals: Goal[] = await goalsStore.getAll();
  const deletedGoalIds = new Set<ID>();
  for (const goal of goals) {
    if (goal.sphereId !== sphereId) continue;
    for (const id of goalSubtreeIds(goals, goal.id)) deletedGoalIds.add(id);
  }
  await tx.objectStore('spheres').delete(sphereId);
  for (const id of deletedGoalIds) {
    await goalsStore.delete(id);
  }
  const measurements: Measurement[] = await tx.objectStore('measurements').getAll();
  for (const measurement of measurements) {
    if (deletedGoalIds.has(measurement.goalId)) {
      await tx.objectStore('measurements').delete(measurement.id);
    }
  }
  const tasks: Task[] = await tx.objectStore('tasks').getAll();
  for (const task of tasks) {
    if (task.goalId !== null && deletedGoalIds.has(task.goalId)) {
      await tx.objectStore('tasks').delete(task.id);
    }
  }
  const notes: Note[] = await tx.objectStore('notes').getAll();
  for (const note of notes) {
    const unlinkSphere = note.sphereId === sphereId;
    const unlinkGoal = note.goalId !== null && deletedGoalIds.has(note.goalId);
    if (unlinkSphere || unlinkGoal) {
      await tx.objectStore('notes').put({
        ...note,
        sphereId: unlinkSphere ? null : note.sphereId,
        goalId: unlinkGoal ? null : note.goalId,
      });
    }
  }
  await tx.done;
}

async function deleteHabitCascade(db: IDBPDatabase, habitId: ID): Promise<void> {
  const tx = db.transaction(['habits', 'habitDays'], 'readwrite');
  await tx.objectStore('habits').delete(habitId);
  const days: HabitDay[] = await tx.objectStore('habitDays').getAll();
  for (const day of days) {
    if (day.completedHabitIds.includes(habitId)) {
      await tx.objectStore('habitDays').put({
        ...day,
        completedHabitIds: day.completedHabitIds.filter((id) => id !== habitId),
      });
    }
  }
  await tx.done;
}

export async function createRepository(options?: RepositoryOptions): Promise<Repository> {
  const dbName = options?.dbName ?? DEFAULT_DB_NAME;
  const db = await openDB(dbName, DB_VERSION, {
    upgrade(db, oldVersion, _newVersion, _tx) {
      // v1: one object store per collection + a key-value meta store.
      if (oldVersion < 1) {
        db.createObjectStore('spheres', { keyPath: 'id' });
        db.createObjectStore('goals', { keyPath: 'id' });
        db.createObjectStore('measurements', { keyPath: 'id' });
        db.createObjectStore('tasks', { keyPath: 'id' });
        db.createObjectStore('habits', { keyPath: 'id' });
        db.createObjectStore('habitDays', { keyPath: 'date' });
        db.createObjectStore('notes', { keyPath: 'id' });
        db.createObjectStore('meta');
      }
      // Future versions: add explicit ordered migration branches, e.g.
      // if (oldVersion < 2) { /* migrate */ }
    },
  });
  await ensureSeeded(db);
  const tabSync = createTabSyncSender();
  const repository: Repository = {
    loadAll: () => loadAll(db),
    put: async (collection, item) => {
      await put(db, collection, item);
      tabSync.notify();
    },
    putMany: async (collection, items) => {
      await putMany(db, collection, items);
      tabSync.notify();
    },
    remove: async (collection, id) => {
      await remove(db, collection, id);
      tabSync.notify();
    },
    exportBackup: () => exportBackup(db),
    importBackup: async (raw) => {
      const snapshot = await importBackup(db, raw);
      tabSync.notify();
      return snapshot;
    },
    deleteGoalCascade: async (goalId) => {
      await deleteGoalCascade(db, goalId);
      tabSync.notify();
    },
    deleteSphereCascade: async (sphereId) => {
      await deleteSphereCascade(db, sphereId);
      tabSync.notify();
    },
    deleteHabitCascade: async (habitId) => {
      await deleteHabitCascade(db, habitId);
      tabSync.notify();
    },
  };
  registerTabSyncSource(repository, tabSync.sourceId);
  return repository;
}
