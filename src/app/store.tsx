import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type {
  Backup,
  CollectionItem,
  CollectionName,
  DataSnapshot,
  ID,
} from '../domain/types';
import type { DailyGoalDraft } from '../domain';
import { createRepository, type Repository } from '../persistence/repository';
import { getTabSyncSource, subscribeToDataChanges } from '../persistence/tabSync';

export interface StoreValue {
  data: DataSnapshot | null;
  loading: boolean;
  fatalError: string | null;
  reload(): Promise<void>;
  applyPlannerChange: Repository['applyPlannerChange'];
  saveDailyGoal(draft: DailyGoalDraft, expectedStatus?: 'reserve'): Promise<void>;
  completeDailyGoal(id: ID): Promise<void>;
  confirmGoalAchievement: Repository['confirmGoalAchievement'];
  markGoalStage(id: ID, stageId: ID, completed: boolean): Promise<void>;
  markDailySubgoal(id: ID, stageId: ID, completed: boolean): Promise<void>;
  saveItem<K extends CollectionName>(collection: K, item: CollectionItem<K>): Promise<void>;
  appendDotGoals: Repository['appendDotGoals'];
  saveMany<K extends CollectionName>(collection: K, items: CollectionItem<K>[]): Promise<void>;
  removeItem(collection: CollectionName, id: ID): Promise<void>;
  cancelRoutine: Repository['cancelRoutine'];
  deleteSphere(sphereId: ID): Promise<void>;
  deleteGoal(goalId: ID): Promise<void>;
  deleteHabit(habitId: ID): Promise<void>;
  importBackup(raw: unknown, fromAgentFile?: boolean, expectedData?: DataSnapshot): Promise<void>;
  exportBackup(): Promise<Backup>;
}

const StoreContext = createContext<StoreValue | null>(null);

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export function DataProvider({
  children,
  repository,
}: {
  children: ReactNode;
  repository?: Repository;
}) {
  const [repo, setRepo] = useState<Repository | null>(repository ?? null);
  const [data, setData] = useState<DataSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [fatalError, setFatalError] = useState<string | null>(null);

  const refresh = useCallback(async (target: Repository) => {
    setData(await target.loadAll());
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoading(true);
      setFatalError(null);
      try {
        const instance = repository ?? (await createRepository());
        if (cancelled) return;
        setRepo(instance);
        const snapshot = await instance.loadAll();
        if (!cancelled) setData(snapshot);
      } catch (error) {
        if (!cancelled) setFatalError(errorMessage(error));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [repository]);

  // Same-browser tab sync only: another tab mutating IndexedDB pings us to reload the snapshot.
  useEffect(() => {
    if (!repo) return;
    let disposed = false;
    const unsubscribe = subscribeToDataChanges(
      () => {
        if (disposed) return;
        repo
          .loadAll()
          .then((snapshot) => {
            if (!disposed) setData(snapshot);
          })
          .catch(() => {
            // Background refresh failed; keep the current snapshot.
          });
      },
      { ignoreSource: getTabSyncSource(repo) },
    );
    return () => {
      disposed = true;
      unsubscribe();
    };
  }, [repo]);

  const mutate = useCallback(
    async (action: (target: Repository) => Promise<void>) => {
      if (!repo) throw new Error('Хранилище ещё не готово');
      await action(repo);
      await refresh(repo);
    },
    [repo, refresh],
  );

  const value = useMemo<StoreValue>(
    () => ({
      data,
      loading,
      fatalError,
      reload: async () => {
        if (repo) await refresh(repo);
      },
      saveItem: (collection, item) => mutate((target) => target.put(collection, item)),
      applyPlannerChange: change => mutate(target => target.applyPlannerChange(change)),
      saveDailyGoal: (draft, expectedStatus) => mutate((target) => target.saveDailyGoal(draft, expectedStatus)),
      completeDailyGoal: (id) => mutate((target) => target.completeDailyGoal(id)),
      confirmGoalAchievement: (...args) => mutate((target) => target.confirmGoalAchievement(...args)),
      markGoalStage: (id, stageId, completed) => mutate((target) => target.markGoalStage(id, stageId, completed)),
      markDailySubgoal: (id, stageId, completed) => mutate((target) => target.markDailySubgoal(id, stageId, completed)),
      appendDotGoals: async (goals) => {
        if (!repo) throw new Error('Хранилище ещё не готово');
        const count = await repo.appendDotGoals(goals);
        await refresh(repo);
        return count;
      },
      saveMany: (collection, items) => mutate((target) => target.putMany(collection, items)),
      removeItem: (collection, id) => mutate((target) => target.remove(collection, id)),
      cancelRoutine: (...args) => mutate((target) => target.cancelRoutine(...args)),
      deleteSphere: (sphereId) => mutate((target) => target.deleteSphereCascade(sphereId)),
      deleteGoal: (goalId) => mutate((target) => target.deleteGoalCascade(goalId)),
      deleteHabit: (habitId) => mutate((target) => target.deleteHabitCascade(habitId)),
      importBackup: async (raw, fromAgentFile, expectedData) => {
        if (!repo) throw new Error('Хранилище ещё не готово');
        const snapshot = await repo.importBackup(raw, fromAgentFile, expectedData);
        setData(snapshot);
      },
      exportBackup: async () => {
        if (!repo) throw new Error('Хранилище ещё не готово');
        return repo.exportBackup();
      },
    }),
    [data, loading, fatalError, repo, refresh, mutate],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useData(): StoreValue {
  const value = useContext(StoreContext);
  if (!value) throw new Error('useData must be used inside DataProvider');
  return value;
}
