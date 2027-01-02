import { openDB, type IDBPDatabase, type IDBPTransaction } from 'idb';
import { scopeVersion, type PlannerChange } from '../domain/plannerChanges';
import {
  changeTaskStatus,
  journalEntry,
  toDateKey,
  createBackup,
  createTask,
  dailyGoalFromDraft,
  explainGoalProgress,
  goalSubtreeIds,
  newId,
  nowIso,
  validateBackup,
  DEFAULT_SPHERE_PRESETS,
  type DailyGoalDraft,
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
  Sphere,
  SpherePreset,
  Task,
} from '../domain/types';
import { createTabSyncSender, registerTabSyncSource } from './tabSync';
import { goalDraftKey } from '../domain/dotGoals';

export interface RepositoryOptions {
  /** Override IndexedDB database name (tests). */
  dbName?: string;
}

export interface Repository {
  loadAll(): Promise<DataSnapshot>;
  appendDotGoals(goals: Goal[]): Promise<number>;
  applyPlannerChange(change: PlannerChange | PlannerChange[]): Promise<void>;
  saveDailyGoal(draft: DailyGoalDraft, expectedStatus?: Goal['status']): Promise<void>;
  completeDailyGoal(id: ID): Promise<void>;
  confirmGoalAchievement(id: ID, expectedUpdatedAt: string, expectedBasis: string, reason: string): Promise<void>;
  markGoalStage(id: ID, stageId: ID, completed: boolean): Promise<void>;
  markDailySubgoal(id: ID, stageId: ID, completed: boolean): Promise<void>;
  put<K extends CollectionName>(collection: K, item: CollectionItem<K>): Promise<void>;
  putMany<K extends CollectionName>(collection: K, items: CollectionItem<K>[]): Promise<void>;
  remove(collection: CollectionName, id: ID): Promise<void>;
  cancelRoutine(routineId: ID, from: string): Promise<void>;
  exportBackup(): Promise<Backup>;
  /** Validates and atomically replaces all data. Throws Error with a readable message; on failure existing data stays untouched. */
  importBackup(raw: unknown, fromAgentFile?: boolean, expectedData?: DataSnapshot): Promise<DataSnapshot>;
  /** Deletes goal, all descendant goals, their measurements and linked tasks; unlinks notes. */
  deleteGoalCascade(goalId: ID): Promise<void>;
  /** Deletes sphere, all its goals (cascade), their measurements/tasks; unlinks notes. */
  deleteSphereCascade(sphereId: ID): Promise<void>;
  /** Deletes habit and removes its marks from habit days. */
  deleteHabitCascade(habitId: ID): Promise<void>;
}

const DEFAULT_DB_NAME = 'life-galaxy';
const DB_VERSION = 4;
/** IndexedDB meta schema version (independent from the backup format version). */
const META_SCHEMA_VERSION = 4;
const COLLECTIONS = [
  'spheres',
  'goals',
  'measurements',
  'tasks',
  'habits',
  'habitDays',
  'notes',
  'reviews',
] as const;

/** v1 default spheres (before the Life Wheel sample); used only to detect untouched seeds. */
const LEGACY_V1_SPHERE_PRESETS: ReadonlyArray<{ name: string; color: string }> = [
  { name: 'Карьера', color: '#80b7ff' },
  { name: 'Здоровье', color: '#83d6ae' },
  { name: 'Финансы', color: '#e6c17d' },
  { name: 'Английский', color: '#b7a0ff' },
  { name: 'Отношения', color: '#efa1c2' },
  { name: 'Досуг', color: '#7dd5e6' },
  { name: 'Гармония', color: '#b2c7a6' },
];

/** v2 (v1.3) 8 default spheres; used for the v1->v2 intermediate seed and untouched detection. */
const LEGACY_V2_SPHERE_PRESETS: SpherePreset[] = [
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

function matchesLegacyV1Spheres(spheres: Sphere[]): boolean {
  if (spheres.length !== LEGACY_V1_SPHERE_PRESETS.length) return false;
  const legacyByName = new Map(LEGACY_V1_SPHERE_PRESETS.map((preset) => [preset.name, preset]));
  const seen = new Set<string>();
  for (const sphere of spheres) {
    const legacy = legacyByName.get(sphere.name);
    if (!legacy || seen.has(sphere.name)) return false;
    if (sphere.color !== legacy.color) return false;
    if (sphere.description !== '') return false;
    if (sphere.archived !== false) return false;
    seen.add(sphere.name);
  }
  return seen.size === LEGACY_V1_SPHERE_PRESETS.length;
}

function matchesLegacyV2Spheres(spheres: Sphere[]): boolean {
  if (spheres.length !== LEGACY_V2_SPHERE_PRESETS.length) return false;
  const presetByName = new Map(LEGACY_V2_SPHERE_PRESETS.map((preset) => [preset.name, preset]));
  const seen = new Set<string>();
  for (const sphere of spheres) {
    const preset = presetByName.get(sphere.name);
    if (!preset || seen.has(sphere.name)) return false;
    if (sphere.color !== preset.color) return false;
    if (sphere.description !== preset.description) return false;
    if (sphere.patternIndex !== preset.patternIndex) return false;
    if (sphere.archived !== false) return false;
    seen.add(sphere.name);
  }
  return seen.size === LEGACY_V2_SPHERE_PRESETS.length;
}

async function hasSphereReferences(
  tx: IDBPTransaction<unknown, string[], 'versionchange'>,
  sphereIds: Set<string>,
): Promise<boolean> {
  const goals: Goal[] = await tx.objectStore('goals').getAll();
  if (goals.some((goal) => sphereIds.has(goal.sphereId))) return true;
  const notes: Note[] = await tx.objectStore('notes').getAll();
  if (notes.some((note) => note.sphereId !== null && sphereIds.has(note.sphereId))) return true;
  const tasks: Task[] = await tx.objectStore('tasks').getAll();
  return tasks.some(
    (task) => typeof task.sphereId === 'string' && sphereIds.has(task.sphereId),
  );
}

async function replaceSpheres(
  tx: IDBPTransaction<unknown, string[], 'versionchange'>,
  spheres: Sphere[],
  presets: SpherePreset[],
): Promise<void> {
  const spheresStore = tx.objectStore('spheres');
  for (const sphere of spheres) {
    await spheresStore.delete(sphere.id);
  }
  const now = nowIso();
  for (const preset of presets) {
    await spheresStore.put({
      ...preset,
      id: newId(),
      archived: false,
      createdAt: now,
      updatedAt: now,
    });
  }
}

async function migrateV1ToV2(
  tx: IDBPTransaction<unknown, string[], 'versionchange'>,
): Promise<void> {
  const meta = tx.objectStore('meta');
  const spheres: Sphere[] = await tx.objectStore('spheres').getAll();
  if (matchesLegacyV1Spheres(spheres)) {
    const oldIds = new Set(spheres.map((sphere) => sphere.id));
    if (!(await hasSphereReferences(tx, oldIds))) {
      await replaceSpheres(tx, spheres, LEGACY_V2_SPHERE_PRESETS);
    }
  }
  if (spheres.length > 0) {
    await meta.put(true, 'seeded');
  }
  await meta.put(2, 'schemaVersion');
}

async function migrateV2ToV3(
  tx: IDBPTransaction<unknown, string[], 'versionchange'>,
): Promise<void> {
  const meta = tx.objectStore('meta');
  const spheres: Sphere[] = await tx.objectStore('spheres').getAll();
  if (matchesLegacyV2Spheres(spheres)) {
    const oldIds = new Set(spheres.map((sphere) => sphere.id));
    if (!(await hasSphereReferences(tx, oldIds))) {
      await replaceSpheres(tx, spheres, DEFAULT_SPHERE_PRESETS);
    }
  }
  if (spheres.length > 0) {
    await meta.put(true, 'seeded');
  }
  await meta.put(META_SCHEMA_VERSION, 'schemaVersion');
}

async function runMigrations(
  tx: IDBPTransaction<unknown, string[], 'versionchange'>,
  oldVersion: number,
): Promise<void> {
  let version = oldVersion;
  if (version === 1) {
    await migrateV1ToV2(tx);
    version = 2;
  }
  if (version === 2) {
    await migrateV2ToV3(tx);
    version = 3;
  }
  await tx.objectStore('meta').put(META_SCHEMA_VERSION, 'schemaVersion');
}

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
        archived: false,
        createdAt: now,
        updatedAt: now,
      });
    }
    await meta.put(true, 'seeded');
    await meta.put(META_SCHEMA_VERSION, 'schemaVersion');
  }
  await tx.done;
}

async function loadAll(db: IDBPDatabase): Promise<DataSnapshot> {
  const tx = db.transaction([...COLLECTIONS], 'readonly');
  const [spheres, goals, measurements, tasks, habits, habitDays, notes, reviews] = await Promise.all([
    tx.objectStore('spheres').getAll(),
    tx.objectStore('goals').getAll(),
    tx.objectStore('measurements').getAll(),
    tx.objectStore('tasks').getAll(),
    tx.objectStore('habits').getAll(),
    tx.objectStore('habitDays').getAll(),
    tx.objectStore('notes').getAll(),
    tx.objectStore('reviews').getAll(),
  ]);
  await tx.done;
  return { spheres, goals, measurements, tasks, habits, habitDays, notes, ...(reviews.length ? { reviews } : {}) };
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

async function importBackup(db: IDBPDatabase, raw: unknown, fromAgentFile = false, expectedData?: DataSnapshot): Promise<DataSnapshot> {
  const validation = validateBackup(raw);
  if (!validation.ok) {
    throw new Error(validation.errors.join('; '));
  }
  const data = validation.backup.data;
  const tx = db.transaction([...COLLECTIONS, 'meta'], 'readwrite');
  // Mark tx.done as handled so aborting a failed import does not surface as an unhandled rejection.
  tx.done.catch(() => undefined);
  try {
    if (fromAgentFile && (validation.backup.schemaVersion === 2 || await tx.objectStore('reviews').count())) {
      throw new Error('Для данных с сохранёнными обзорами используйте явный импорт и экспорт JSON.');
    }
    if (expectedData) {
      const current = await Promise.all(COLLECTIONS.map(collection => tx.objectStore(collection).getAll()));
      if (current.some((items, index) => JSON.stringify(items) !== JSON.stringify(expectedData[COLLECTIONS[index]] ?? []))) {
        throw new Error('Локальные данные изменились. Синхронизация повторится.');
      }
    }
    for (const collection of COLLECTIONS) {
      const store = tx.objectStore(collection);
      await store.clear();
      for (const item of data[collection] ?? []) {
        await store.put(item);
      }
    }
    await tx.objectStore('meta').put(true, 'seeded');
    await tx.objectStore('meta').put(META_SCHEMA_VERSION, 'schemaVersion');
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
    upgrade(db, oldVersion, _newVersion, tx) {
      db.createObjectStore('reviews', { keyPath: 'id' });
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
      // v2: replace untouched legacy v1 7 default spheres with the 8 Life Wheel defaults.
      // v3: replace untouched v1.3 8 default spheres with the 6 v1.5 presets.
      if (oldVersion >= 1 && oldVersion < 3) {
        runMigrations(tx, oldVersion).catch(() => {
          try {
            tx.abort();
          } catch {
            // Transaction is already aborted or finished.
          }
        });
      }
      if (oldVersion === 3) void tx.objectStore('meta').put(META_SCHEMA_VERSION, 'schemaVersion');

    },
  });
  await ensureSeeded(db);
  const tabSync = createTabSyncSender();

  async function markStage(id: ID, stageId: ID, completed: boolean, dailyOnly: boolean) {
    const tx = db.transaction('goals', 'readwrite');
    const goal: Goal | undefined = await tx.store.get(id);
    if (!goal || (dailyOnly && (!goal.dailyPlan || goal.status !== 'active')) || !goal.stages.some((stage) => stage.id === stageId)) {
      throw new Error('Этап больше недоступен');
    }
    const stages = goal.stages.map((stage) => stage.id === stageId ? { ...stage, completed } : stage);
    await Promise.all([tx.store.put({ ...goal, stages, updatedAt: nowIso() }), tx.done]);
    tabSync.notify();
  }

  const repository: Repository = {
    loadAll: () => loadAll(db),
    appendDotGoals: async (drafts) => {
      const tx = db.transaction(['spheres', 'goals'], 'readwrite');
      const store = tx.objectStore('goals');
      const [existing, spheres]: [Goal[], Sphere[]] = await Promise.all([
        store.getAll(), tx.objectStore('spheres').getAll(),
      ]);
      const activeSpheres = new Set(spheres.filter((sphere) => !sphere.archived).map((sphere) => sphere.id));
      if (drafts.some((goal) => !activeSpheres.has(goal.sphereId))) {
        throw new Error('Одна из сфер изменилась. Выберите файл повторно.');
      }
      const keys = new Set(existing.map(goalDraftKey));
      const added = drafts.filter((goal) => {
        const key = goalDraftKey(goal);
        if (keys.has(key)) return false;
        keys.add(key);
        return true;
      });
      await Promise.all([...added.map((goal) => store.add(goal)), tx.done]);
      if (added.length) tabSync.notify();
      return added.length;
    },
    applyPlannerChange: async input => {
      const changes = Array.isArray(input) ? input : [input];
      const tx = db.transaction(['spheres', 'goals', 'tasks', 'measurements', 'notes'], 'readwrite');
      const [spheres, goals, tasks, measurements] = await Promise.all([
        tx.objectStore('spheres').getAll(), tx.objectStore('goals').getAll(),
        tx.objectStore('tasks').getAll(), tx.objectStore('measurements').getAll(),
      ]);
      if (changes.some(change => !spheres.some(s => s.id === change.sphereId && !s.archived) ||
          scopeVersion({ spheres, goals, tasks, measurements }, change.sphereId) !== change.version)) {
        throw Error('Данные изменились. Запросите обновлённое предложение.');
      }
      const removals = new Set(changes.flatMap(change => change.remove ? [change.remove] : []));
      if (removals.size) {
        const notes: Note[] = await tx.objectStore('notes').getAll();
        if (notes.some(note => note.goalId && removals.has(note.goalId)) ||
            goals.some(goal => goal.parentId && removals.has(goal.parentId))) {
          throw Error('У цели есть связанные записи. Перенесите её в архив.');
        }
      }
      await Promise.all([
        tx.objectStore('notes').add(journalEntry('agent', toDateKey(), 'Предложение агента применено',
          changes.flatMap(change => change.summary).join('\n'))),
        ...changes.flatMap(change => [
          change.goal && tx.objectStore('goals').put(change.goal),
          change.task && tx.objectStore('tasks').put(change.task),
          change.measurement && tx.objectStore('measurements').add(change.measurement),
          change.note && tx.objectStore('notes').add(change.note),
          change.remove && tx.objectStore('goals').delete(change.remove),
        ]),
        tx.done,
      ]);
      tabSync.notify();
    },
    saveDailyGoal: async (draft, expectedStatus) => {
      const goal = dailyGoalFromDraft(draft);
      const tx = db.transaction(['spheres', 'goals', 'tasks'], 'readwrite');
      const goals = tx.objectStore('goals');
      const current: Goal | undefined = await goals.get(goal.id);
      if (current && !expectedStatus) {
        if (current.dailyPlan && current.sphereId === goal.sphereId) {
          await tx.done;
          return;
        }
        throw new Error('Идентификатор цели уже занят');
      }
      if (expectedStatus && (current?.status !== expectedStatus || !current.dailyPlan ||
          (draft.expectedUpdatedAt !== undefined && current.updatedAt !== draft.expectedUpdatedAt))) {
        throw new Error('Цель изменилась. Откройте её снова');
      }
      const sphere: Sphere | undefined = await tx.objectStore('spheres').get(goal.sphereId);
      if (!sphere || sphere.archived || (current && current.sphereId !== goal.sphereId)) {
        throw new Error('Сфера недоступна');
      }
      const tasks = tx.objectStore('tasks');
      const taskId = `${goal.id}:daily-task`;
      const existing: Task | undefined = await tasks.get(taskId);
      if (existing && existing.goalId !== goal.id) throw new Error('Связанная задача больше недоступна');
      const title = draft.task.trim();
      const task = title && goal.status === 'active' ? (existing
        ? { ...existing, title, date: draft.date, updatedAt: goal.updatedAt }
        : { ...createTask({ title, date: draft.date, goalId: goal.id, sphereId: goal.sphereId }), id: taskId })
        : null;
      if (current) {
        goal.createdAt = current.createdAt;
        goal.parentId = current.parentId;
      }
      if (task || existing) {
        await Promise.all([goals.put(goal), task ? tasks.put(task) : tasks.delete(taskId), tx.done]);
      } else {
        await Promise.all([goals.put(goal), tx.done]);
      }
      tabSync.notify();
    },
    confirmGoalAchievement: async (id, expectedUpdatedAt, expectedBasis, reason) => {
      const tx = db.transaction(['goals', 'measurements'], 'readwrite');
      const goals = tx.objectStore('goals');
      const goal: Goal | undefined = await goals.get(id);
      if (!goal || goal.dailyPlan || goal.status !== 'active') throw new Error('Цель уже не в работе');
      const { progress, basis } = explainGoalProgress(goal, await tx.objectStore('measurements').getAll());
      if (goal.updatedAt !== expectedUpdatedAt || basis !== expectedBasis) {
        throw new Error('Цель или её измерение изменились. Проверьте текущий результат и повторите подтверждение.');
      }
      const explanation = reason.trim();
      if ((!progress || progress.rawPercent < 100) && !explanation) {
        throw new Error('Укажите, почему считаете цель достигнутой.');
      }
      const confirmedAt = nowIso();
      const achievement = { confirmedAt, basis, reason: explanation };
      await Promise.all([
        goals.put({ ...goal, status: 'completed', achievement, updatedAt: confirmedAt }),
        tx.done,
      ]);
      tabSync.notify();
    },
    completeDailyGoal: async (id) => {
      const tx = db.transaction('goals', 'readwrite');
      const goal: Goal | undefined = await tx.store.get(id);
      if (!goal?.dailyPlan || goal.status !== 'active') throw new Error('Цель уже не в работе');
      await Promise.all([tx.store.put({ ...goal, status: 'completed', updatedAt: nowIso() }), tx.done]);
      tabSync.notify();
    },
    markGoalStage: (id, stageId, completed) => markStage(id, stageId, completed, false),
    markDailySubgoal: (id, stageId, completed) => markStage(id, stageId, completed, true),
    put: async (collection, item) => {
      await put(db, collection, item);
      tabSync.notify();
    },
    putMany: async (collection, items) => {
      await putMany(db, collection, items);
      tabSync.notify();
    },
    cancelRoutine: async (routineId, from) => {
      const tx = db.transaction('tasks', 'readwrite');
      const tasks: Task[] = await tx.store.getAll();
      await Promise.all([
        ...tasks.filter((task) => task.routineId === routineId && task.date >= from && task.status === 'planned')
          .map((task) => tx.store.put(changeTaskStatus(task, 'cancelled'))),
        tx.done,
      ]);
      tabSync.notify();
    },
    remove: async (collection, id) => {
      await remove(db, collection, id);
      tabSync.notify();
    },
    exportBackup: () => exportBackup(db),
    importBackup: async (raw, fromAgentFile, expectedData) => {
      const snapshot = await importBackup(db, raw, fromAgentFile, expectedData);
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
