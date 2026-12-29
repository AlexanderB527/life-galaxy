export interface BrowserStorageInfo {
  supported: boolean;
  usage: number | null;
  quota: number | null;
  persisted: boolean | null;
}

interface StorageManagerLike {
  estimate?: () => Promise<{ usage?: unknown; quota?: unknown }>;
  persisted?: () => Promise<unknown>;
  persist?: () => Promise<unknown>;
}

function getStorageManager(): StorageManagerLike | null {
  if (typeof navigator === 'undefined') return null;
  const storage = (navigator as unknown as { storage?: unknown }).storage;
  if (typeof storage !== 'object' || storage === null) return null;
  return storage as StorageManagerLike;
}

function isSupported(storage: StorageManagerLike): boolean {
  return (
    typeof storage.estimate === 'function' ||
    typeof storage.persisted === 'function' ||
    typeof storage.persist === 'function'
  );
}

function finiteNumberOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

export async function getBrowserStorageInfo(): Promise<BrowserStorageInfo> {
  const storage = getStorageManager();
  if (!storage || !isSupported(storage)) {
    return { supported: false, usage: null, quota: null, persisted: null };
  }

  let usage: number | null = null;
  let quota: number | null = null;
  let persisted: boolean | null = null;

  if (typeof storage.estimate === 'function') {
    try {
      const estimate = await storage.estimate();
      if (estimate && typeof estimate === 'object') {
        usage = finiteNumberOrNull(estimate.usage);
        quota = finiteNumberOrNull(estimate.quota);
      }
    } catch {
      // Estimate is unavailable; keep nulls.
    }
  }

  if (typeof storage.persisted === 'function') {
    try {
      const value = await storage.persisted();
      if (typeof value === 'boolean') persisted = value;
    } catch {
      // Persistence status is unavailable; keep null.
    }
  }

  return { supported: true, usage, quota, persisted };
}

export async function requestPersistentStorage(): Promise<boolean> {
  const storage = getStorageManager();
  if (!storage || typeof storage.persist !== 'function') return false;
  try {
    const result = await storage.persist();
    return result === true;
  } catch {
    return false;
  }
}
