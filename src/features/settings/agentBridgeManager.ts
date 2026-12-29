import type { Backup } from '../../domain';
import { subscribeToDataChanges } from '../../persistence/tabSync';
import {
  agentErrorText,
  canonicalJson,
  classifyAgentFileContent,
  formatSyncTime,
  serializeBackupForAgent,
} from './agentFileHelpers';
import {
  clearAgentHandle,
  getShowOpenFilePicker,
  loadAgentHandle,
  saveAgentHandle,
  type AgentFileHandle,
} from './agentHandleStore';

export const AGENT_SYNC_DEBOUNCE_MS = 400;
export const AGENT_READ_POLL_MS = 1500;

export interface AgentConnectedFile {
  handle: AgentFileHandle;
  fileName: string;
}

export interface AgentPendingImport {
  handle: AgentFileHandle;
  fileName: string;
  raw: unknown;
  text: string;
  backup: Backup;
}

export interface AgentBridgeNote {
  kind: 'status' | 'alert';
  text: string;
}

export interface AgentBridgeState {
  supported: boolean;
  connected: AgentConnectedFile | null;
  pending: AgentPendingImport | null;
  note: AgentBridgeNote | null;
  busy: boolean;
}

export interface AgentStoreApi {
  exportBackup: () => Promise<Backup>;
  importBackup: (raw: unknown) => Promise<void>;
}

let state: AgentBridgeState = {
  supported: false,
  connected: null,
  pending: null,
  note: null,
  busy: false,
};
const listeners = new Set<() => void>();
let storeApi: AgentStoreApi | null = null;
let initialized = false;
let restoring = false;

let unsubscribeDataChanges: (() => void) | null = null;
let pollTimer: number | null = null;
let writeTimer: number | null = null;
let focusHandler: (() => void) | null = null;
let visibilityHandler: (() => void) | null = null;

let lastSyncedText: string | null = null;
let lastSyncedData: string | null = null;
let invalidText: string | null = null;
let writing = false;
let pendingWrite = false;
let reading = false;

function setState(patch: Partial<AgentBridgeState>): void {
  state = { ...state, ...patch };
  for (const listener of [...listeners]) listener();
}

export function getAgentBridgeState(): AgentBridgeState {
  return state;
}

export function subscribeAgentBridge(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function readFileText(file: File): Promise<string> {
  if (file && typeof file.text === 'function') return file.text();
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.onerror = () => reject(reader.error ?? new Error('Не удалось прочитать файл'));
      reader.readAsText(file);
    });
  }
  throw new Error('Браузер не умеет читать выбранный файл');
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

function stopSync(): void {
  if (unsubscribeDataChanges) {
    unsubscribeDataChanges();
    unsubscribeDataChanges = null;
  }
  if (pollTimer !== null) {
    window.clearInterval(pollTimer);
    pollTimer = null;
  }
  if (writeTimer !== null) {
    window.clearTimeout(writeTimer);
    writeTimer = null;
  }
  if (focusHandler) {
    window.removeEventListener('focus', focusHandler);
    focusHandler = null;
  }
  if (visibilityHandler) {
    document.removeEventListener('visibilitychange', visibilityHandler);
    visibilityHandler = null;
  }
  pendingWrite = false;
}

function startSync(handle: AgentFileHandle, fileName: string): void {
  stopSync();
  // Same-tab mutations also broadcast on this channel; the fingerprint check prevents write loops.
  unsubscribeDataChanges = subscribeToDataChanges(() => {
    scheduleWriteCheck();
  });
  const readNow = () => {
    void readExternalChange(handle, fileName);
  };
  pollTimer = window.setInterval(() => {
    if (document.visibilityState === 'hidden') return;
    readNow();
  }, AGENT_READ_POLL_MS);
  focusHandler = readNow;
  visibilityHandler = () => {
    if (document.visibilityState === 'visible') readNow();
  };
  window.addEventListener('focus', focusHandler);
  document.addEventListener('visibilitychange', visibilityHandler);
}

function setConnected(next: AgentConnectedFile | null): void {
  const previous = state.connected;
  setState({ connected: next });
  if (next && (!previous || previous.handle !== next.handle)) {
    startSync(next.handle, next.fileName);
  } else if (!next && previous) {
    stopSync();
  }
}

function scheduleWriteCheck(): void {
  const current = state.connected;
  if (!current) return;
  if (invalidText !== null) return;
  if (writeTimer !== null) window.clearTimeout(writeTimer);
  const handle = current.handle;
  writeTimer = window.setTimeout(() => {
    writeTimer = null;
    void writeLocalChanges(handle);
  }, AGENT_SYNC_DEBOUNCE_MS);
}

async function writeLocalChanges(handle: AgentFileHandle, force = false): Promise<boolean> {
  if (!force) {
    const current = state.connected;
    if (!current || current.handle !== handle) return false;
    if (invalidText !== null) return false;
  }
  if (!storeApi) return false;
  if (writing) {
    pendingWrite = true;
    return false;
  }
  writing = true;
  try {
    const backup = await storeApi.exportBackup();
    const fingerprint = canonicalJson(backup.data);
    if (!force && fingerprint === lastSyncedData && lastSyncedText !== null) {
      return false;
    }
    const json = serializeBackupForAgent(backup);
    const writable = await handle.createWritable();
    await writable.write(json);
    await writable.close();
    lastSyncedText = json;
    lastSyncedData = fingerprint;
    invalidText = null;
    const current = state.connected;
    if (current && current.handle === handle) {
      setState({
        note: {
          kind: 'status',
          text: `Файл подключён: ${current.fileName} · синхронизировано ${formatSyncTime()}`,
        },
      });
    }
    return true;
  } catch (error) {
    const current = state.connected;
    if (force || (current && current.handle === handle)) {
      setState({
        note: {
          kind: 'alert',
          text: `Не удалось записать файл агента: ${agentErrorText(error, 'ошибка записи')}`,
        },
      });
    }
    return false;
  } finally {
    writing = false;
    if (pendingWrite) {
      pendingWrite = false;
      const current = state.connected;
      if (current) {
        window.setTimeout(() => {
          void writeLocalChanges(current.handle);
        }, AGENT_SYNC_DEBOUNCE_MS);
      }
    }
  }
}

async function readExternalChange(handle: AgentFileHandle, fileName: string): Promise<void> {
  if (reading || writing) return;
  const current = state.connected;
  if (!current || current.handle !== handle) return;
  reading = true;
  const startSyncedText = lastSyncedText;
  try {
    const file = await handle.getFile();
    const text = await readFileText(file);
    if (writing) return;
    const stillCurrent = state.connected;
    if (!stillCurrent || stillCurrent.handle !== handle) return;
    if (lastSyncedText !== startSyncedText) return;
    if (text === lastSyncedText) {
      if (invalidText !== null) {
        invalidText = null;
        setState({
          note: {
            kind: 'status',
            text: `Файл подключён: ${fileName} · синхронизировано ${formatSyncTime()}`,
          },
        });
      }
      return;
    }
    const classified = classifyAgentFileContent(text);
    if (classified.kind === 'valid') {
      const previousText = lastSyncedText;
      const previousFingerprint = lastSyncedData;
      lastSyncedText = text;
      lastSyncedData = canonicalJson(classified.backup.data);
      invalidText = null;
      try {
        if (!storeApi) throw new Error('Хранилище приложения недоступно');
        await storeApi.importBackup(classified.raw);
      } catch (error) {
        lastSyncedText = previousText;
        lastSyncedData = previousFingerprint;
        setState({
          note: {
            kind: 'alert',
            text: `Не удалось загрузить изменения из файла агента: ${agentErrorText(error, 'ошибка импорта')}`,
          },
        });
        return;
      }
      setState({
        note: {
          kind: 'status',
          text: `Изменения из файла загружены: ${fileName}. Файл подключён: ${fileName} · синхронизировано ${formatSyncTime()}`,
        },
      });
      return;
    }
    if (invalidText !== text) {
      invalidText = text;
      const reason =
        classified.kind === 'invalid' ? classified.errors.slice(0, 3).join('; ') : 'файл пуст';
      setState({
        note: {
          kind: 'alert',
          text: `Файл агента содержит некорректные данные: ${reason}. Данные в приложении не изменены, файл не перезаписан.`,
        },
      });
    }
  } catch (error) {
    const stillCurrent = state.connected;
    if (stillCurrent && stillCurrent.handle === handle) {
      setState({
        note: {
          kind: 'alert',
          text: `Не удалось прочитать файл агента: ${agentErrorText(error, 'ошибка чтения')}`,
        },
      });
    }
  } finally {
    reading = false;
  }
}

async function restoreStoredHandle(): Promise<void> {
  if (restoring || state.connected || !storeApi) return;
  restoring = true;
  try {
    const stored = await loadAgentHandle();
    if (!stored) return;
    if (typeof stored.getFile !== 'function' || typeof stored.createWritable !== 'function') return;
    if (typeof stored.queryPermission === 'function' || typeof stored.requestPermission === 'function') {
      let permission: PermissionState = 'prompt';
      if (typeof stored.queryPermission === 'function') {
        permission = await stored.queryPermission({ mode: 'readwrite' }).catch(() => 'prompt' as PermissionState);
      }
      if (permission !== 'granted' && typeof stored.requestPermission === 'function') {
        permission = await stored
          .requestPermission({ mode: 'readwrite' })
          .catch(() => 'prompt' as PermissionState);
      }
      if (permission !== 'granted') return;
    }
    const file = await stored.getFile();
    const text = await readFileText(file);
    const fileName = stored.name || file.name || 'файл агента';
    const classified = classifyAgentFileContent(text);
    if (classified.kind === 'empty') {
      if (!storeApi) return;
      const backup = await storeApi.exportBackup();
      const json = serializeBackupForAgent(backup);
      const writable = await stored.createWritable();
      await writable.write(json);
      await writable.close();
      lastSyncedText = json;
      lastSyncedData = canonicalJson(backup.data);
      invalidText = null;
      setConnected({ handle: stored, fileName });
      setState({
        note: {
          kind: 'status',
          text: `Файл подключён: ${fileName} · синхронизировано ${formatSyncTime()}`,
        },
      });
      return;
    }
    if (classified.kind === 'valid') {
      const fingerprint = canonicalJson(classified.backup.data);
      const currentBackup = await storeApi.exportBackup();
      const currentFingerprint = canonicalJson(currentBackup.data);
      if (currentFingerprint === fingerprint) {
        lastSyncedText = text;
        lastSyncedData = fingerprint;
        invalidText = null;
        setConnected({ handle: stored, fileName });
        setState({
          note: {
            kind: 'status',
            text: `Файл подключён: ${fileName} · синхронизировано ${formatSyncTime()}`,
          },
        });
        return;
      }
      lastSyncedText = text;
      lastSyncedData = fingerprint;
      invalidText = null;
      try {
        await storeApi.importBackup(classified.raw);
      } catch (error) {
        lastSyncedText = null;
        lastSyncedData = null;
        setState({
          note: {
            kind: 'alert',
            text: `Не удалось загрузить данные из файла агента: ${agentErrorText(error, 'ошибка импорта')}`,
          },
        });
        return;
      }
      setConnected({ handle: stored, fileName });
      setState({
        note: {
          kind: 'status',
          text: `Изменения из файла загружены: ${fileName}. Файл подключён: ${fileName} · синхронизировано ${formatSyncTime()}`,
        },
      });
      return;
    }
    invalidText = text;
    setState({
      note: {
        kind: 'alert',
        text: `Файл агента содержит некорректные данные: ${classified.errors.slice(0, 3).join('; ')}. Данные в приложении не изменены, файл не перезаписан.`,
      },
    });
  } catch (error) {
    setState({
      note: {
        kind: 'alert',
        text: `Не удалось восстановить подключение файла агента: ${agentErrorText(error, 'ошибка доступа к файлу')}`,
      },
    });
  } finally {
    restoring = false;
  }
}

export function attachAgentBridge(api: AgentStoreApi): void {
  storeApi = api;
  const supported = getShowOpenFilePicker() !== null;
  if (!initialized) {
    initialized = true;
    setState({ supported });
    if (supported) void restoreStoredHandle();
  } else if (state.supported !== supported) {
    setState({ supported });
  }
}

/** Optional local-change nudge used when BroadcastChannel is unavailable. */
export function notifyAgentLocalDataChanged(): void {
  scheduleWriteCheck();
}

export async function connectAgentFile(): Promise<void> {
  const picker = getShowOpenFilePicker();
  if (!picker) {
    setState({
      note: {
        kind: 'alert',
        text: 'Живой мост доступен в Chrome/Edge на компьютере; на Android и в других браузерах используйте экспорт/импорт JSON.',
      },
    });
    return;
  }
  if (!storeApi) {
    setState({ note: { kind: 'alert', text: 'Хранилище приложения ещё не готово.' } });
    return;
  }
  if (state.connected) return;
  setState({ pending: null, busy: true });
  try {
    let handles: AgentFileHandle[];
    try {
      handles = await picker({
        multiple: false,
        types: [
          {
            description: 'Life Galaxy JSON',
            accept: { 'application/json': ['.json'] },
          },
        ],
      });
    } catch (error) {
      if (isAbortError(error)) return;
      throw error;
    }
    const handle = Array.isArray(handles) ? handles[0] : undefined;
    if (
      !handle ||
      typeof handle.getFile !== 'function' ||
      typeof handle.createWritable !== 'function'
    ) {
      setState({ note: { kind: 'alert', text: 'Выбранный файл не поддерживается браузером.' } });
      return;
    }
    const file = await handle.getFile();
    const text = await readFileText(file);
    const fileName = handle.name || file.name || 'файл агента';
    const classified = classifyAgentFileContent(text);
    if (classified.kind === 'invalid') {
      setState({
        pending: null,
        note: {
          kind: 'alert',
          text: `Файл не является корректным бэкапом Life Galaxy: ${classified.errors.slice(0, 4).join('; ')}. Данные в браузере не изменены.`,
        },
      });
      return;
    }
    if (classified.kind === 'empty') {
      const backup = await storeApi.exportBackup();
      const json = serializeBackupForAgent(backup);
      const writable = await handle.createWritable();
      await writable.write(json);
      await writable.close();
      lastSyncedText = json;
      lastSyncedData = canonicalJson(backup.data);
      invalidText = null;
      await saveAgentHandle(handle);
      setConnected({ handle, fileName });
      setState({
        note: {
          kind: 'status',
          text: `Файл подключён: ${fileName} · синхронизировано ${formatSyncTime()}`,
        },
      });
      return;
    }
    setState({
      pending: {
        handle,
        fileName,
        raw: classified.raw,
        text,
        backup: classified.backup,
      },
      note: {
        kind: 'status',
        text: `Файл «${fileName}» содержит резервную копию. Подтвердите загрузку данных.`,
      },
    });
  } catch (error) {
    setState({
      note: {
        kind: 'alert',
        text: `Не удалось подключить файл агента: ${agentErrorText(error, 'ошибка выбора или чтения файла')}`,
      },
    });
  } finally {
    setState({ busy: false });
  }
}

export async function confirmAgentFileLoad(): Promise<void> {
  const current = state.pending;
  if (!current || !storeApi) return;
  setState({ pending: null, busy: true });
  const previousText = lastSyncedText;
  const previousFingerprint = lastSyncedData;
  lastSyncedText = current.text;
  lastSyncedData = canonicalJson(current.backup.data);
  invalidText = null;
  try {
    await storeApi.importBackup(current.raw);
    await saveAgentHandle(current.handle);
    setConnected({ handle: current.handle, fileName: current.fileName });
    setState({
      note: {
        kind: 'status',
        text: `Загружено из файла: ${current.fileName}. Файл подключён: ${current.fileName} · синхронизировано ${formatSyncTime()}`,
      },
    });
  } catch (error) {
    lastSyncedText = previousText;
    lastSyncedData = previousFingerprint;
    setState({
      note: {
        kind: 'alert',
        text: `Не удалось загрузить данные из файла: ${agentErrorText(error, 'ошибка импорта')}. Данные в браузере не изменены.`,
      },
    });
  } finally {
    setState({ busy: false });
  }
}

export function cancelAgentFilePending(): void {
  setState({
    pending: null,
    note: {
      kind: 'status',
      text: 'Загрузка данных из файла отменена. Данные в браузере не изменены.',
    },
  });
}

export async function disconnectAgentFile(): Promise<void> {
  setConnected(null);
  setState({
    pending: null,
    note: {
      kind: 'status',
      text: 'Файл агента отключён. Синхронизация остановлена, файл не изменён.',
    },
  });
  lastSyncedText = null;
  lastSyncedData = null;
  invalidText = null;
  pendingWrite = false;
  await clearAgentHandle();
}
