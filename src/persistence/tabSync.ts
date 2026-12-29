import { newId, nowIso } from '../domain';

export const DATA_CHANNEL_NAME = 'life-galaxy-data';
export const DATA_STORAGE_KEY = 'life-galaxy-data';

export interface DataChangeMessage {
  type: 'data-changed';
  /** Identifies the sender (tab/repository instance) so it can ignore its own broadcast. */
  source: string;
  at: string;
}

interface ChannelLike {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown): void;
  close(): void;
  unref?: () => void;
}

function unrefChannel(channel: ChannelLike): void {
  if (typeof channel.unref === 'function') channel.unref();
}

function parseDataChangeMessage(value: unknown): DataChangeMessage | null {
  if (typeof value !== 'object' || value === null) return null;
  const record = value as { type?: unknown; source?: unknown; at?: unknown };
  if (record.type !== 'data-changed') return null;
  return {
    type: 'data-changed',
    source: typeof record.source === 'string' ? record.source : '',
    at: typeof record.at === 'string' ? record.at : '',
  };
}

function parseDataChangePayload(raw: string | null): DataChangeMessage | null {
  if (!raw) return null;
  try {
    return parseDataChangeMessage(JSON.parse(raw));
  } catch {
    return null;
  }
}

function sendStorageFallback(message: DataChangeMessage): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DATA_STORAGE_KEY, JSON.stringify(message));
  } catch {
    // localStorage can be unavailable or disabled (private mode); sync is best-effort.
  }
}

export interface TabSyncSender {
  /** Unique id of this sender, included in every broadcast message. */
  readonly sourceId: string;
  notify(): void;
}

/** Broadcasts a "data changed" event to other tabs of the same origin; never throws. */
export function createTabSyncSender(): TabSyncSender {
  const sourceId = newId();
  let channel: ChannelLike | null = null;
  return {
    sourceId,
    notify() {
      const message: DataChangeMessage = { type: 'data-changed', source: sourceId, at: nowIso() };
      if (typeof BroadcastChannel !== 'undefined') {
        try {
          if (!channel) {
            channel = new BroadcastChannel(DATA_CHANNEL_NAME) as unknown as ChannelLike;
            unrefChannel(channel);
          }
          channel.postMessage(message);
          return;
        } catch {
          try {
            channel?.close();
          } catch {
            // Ignore close errors on a broken channel.
          }
          channel = null;
        }
      }
      sendStorageFallback(message);
    },
  };
}

export interface SubscribeOptions {
  /** Ignore messages sent by this source (prevents redundant reloads of the sender's own tab). */
  ignoreSource?: string | null;
}

const sourceByOwner = new WeakMap<object, string>();

/** Associates a repository instance with its tab-sync source id. */
export function registerTabSyncSource(owner: object, sourceId: string): void {
  sourceByOwner.set(owner, sourceId);
}

export function getTabSyncSource(owner: object): string | undefined {
  return sourceByOwner.get(owner);
}

/**
 * Subscribes to same-origin tab data-change events (BroadcastChannel, or a
 * localStorage `storage` event fallback). Returns an unsubscribe function.
 */
export function subscribeToDataChanges(
  onChange: () => void,
  options?: SubscribeOptions,
): () => void {
  const ignoreSource = options?.ignoreSource ?? null;
  const handleMessage = (message: DataChangeMessage | null) => {
    if (!message) return;
    if (ignoreSource !== null && message.source === ignoreSource) return;
    onChange();
  };

  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(DATA_CHANNEL_NAME) as unknown as ChannelLike;
      unrefChannel(channel);
      channel.onmessage = (event: MessageEvent) => {
        handleMessage(parseDataChangeMessage(event.data));
      };
      return () => {
        channel.onmessage = null;
        try {
          channel.close();
        } catch {
          // Ignore close errors.
        }
      };
    } catch {
      // Fall through to the storage-event fallback.
    }
  }

  if (typeof window !== 'undefined' && typeof window.addEventListener === 'function') {
    const handler = (event: StorageEvent) => {
      if (event.key !== DATA_STORAGE_KEY) return;
      handleMessage(parseDataChangePayload(event.newValue));
    };
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener('storage', handler);
    };
  }

  return () => {};
}
