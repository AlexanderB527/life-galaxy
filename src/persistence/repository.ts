import type {
  Backup,
  CollectionItem,
  CollectionName,
  DataSnapshot,
  ID,
} from '../domain/types';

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

// Phase 0 placeholder contract; implemented by `core` in src/persistence/**.
export async function createRepository(_options?: RepositoryOptions): Promise<Repository> {
  throw new Error('Persistence is not implemented yet');
}
