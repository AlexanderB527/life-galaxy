export interface AgentFileWritable {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}

export interface AgentFileHandle {
  kind?: string;
  name: string;
  getFile(): Promise<File>;
  createWritable(options?: { keepExistingData?: boolean }): Promise<AgentFileWritable>;
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
}

export interface AgentFilePickerOptions {
  multiple?: boolean;
  excludeAcceptAllOption?: boolean;
  types?: { description?: string; accept: Record<string, string[]> }[];
}

export type ShowOpenFilePicker = (options?: AgentFilePickerOptions) => Promise<AgentFileHandle[]>;

export function getShowOpenFilePicker(): ShowOpenFilePicker | null {
  if (typeof window === 'undefined') return null;
  const picker = (window as unknown as { showOpenFilePicker?: unknown }).showOpenFilePicker;
  return typeof picker === 'function' ? (picker as ShowOpenFilePicker) : null;
}

const DB_NAME = 'life-galaxy-agent';
const DB_VERSION = 1;
const STORE_NAME = 'handles';
const HANDLE_KEY = 'dataFile';

function openHandleDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB недоступен'));
      return;
    }
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, DB_VERSION);
    } catch (error) {
      reject(error instanceof Error ? error : new Error(String(error)));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Не удалось открыть базу моста агента'));
  });
}

/** Stores the FileSystemFileHandle; returns false if it cannot be persisted (e.g. non-cloneable mock). */
export async function saveAgentHandle(handle: AgentFileHandle): Promise<boolean> {
  try {
    const db = await openHandleDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error ?? new Error('Ошибка сохранения дескриптора файла'));
        tx.onabort = () => reject(tx.error ?? new Error('Сохранение дескриптора файла прервано'));
        tx.objectStore(STORE_NAME).put(handle, HANDLE_KEY);
      });
    } finally {
      db.close();
    }
    return true;
  } catch {
    return false;
  }
}

export async function loadAgentHandle(): Promise<AgentFileHandle | null> {
  try {
    const db = await openHandleDb();
    try {
      return await new Promise<AgentFileHandle | null>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const request = tx.objectStore(STORE_NAME).get(HANDLE_KEY);
        request.onsuccess = () => resolve((request.result as AgentFileHandle | undefined) ?? null);
        request.onerror = () => reject(request.error ?? new Error('Ошибка чтения дескриптора файла'));
      });
    } finally {
      db.close();
    }
  } catch {
    return null;
  }
}

export async function clearAgentHandle(): Promise<void> {
  try {
    const db = await openHandleDb();
    try {
      await new Promise<void>((resolve) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
        tx.onabort = () => resolve();
        tx.objectStore(STORE_NAME).delete(HANDLE_KEY);
      });
    } finally {
      db.close();
    }
  } catch {
    // Best effort cleanup.
  }
}
