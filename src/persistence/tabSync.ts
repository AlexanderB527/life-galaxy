import { nowIso } from '../domain';

export const DATA_CHANNEL_NAME = 'life-galaxy-data';
export const DATA_STORAGE_KEY = 'life-galaxy-data';

export interface DataChangeMessage {
  type: 'data-changed';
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

function isDataChangeMessage(value: unknown): boolean {
  return (
    typeof value === 'object' &&
    value !== null &&
    (value as { type?: unknown }).type === 'data-changed'
  );
}

function isDataChangePayload(raw: string | null): boolean {
  if (!raw) return false;
  try {
    return isDataChangeMessage(JSON.parse(raw));
  } catch {
    return false;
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
  notify(): void;
}

/** Broadcasts a "data changed" event to other tabs of the same origin; never throws. */
export function createTabSyncSender(): TabSyncSender {
  let channel: ChannelLike | null = null;
  return {
    notify() {
      const message: DataChangeMessage = { type: 'data-changed', at: nowIso() };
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

/**
 * Subscribes to same-origin tab data-change events (BroadcastChannel, or a
 * localStorage `storage` event fallback). Returns an unsubscribe function.
 */
export function subscribeToDataChanges(onChange: () => void): () => void {
  if (typeof BroadcastChannel !== 'undefined') {
    try {
      const channel = new BroadcastChannel(DATA_CHANNEL_NAME) as unknown as ChannelLike;
      unrefChannel(channel);
      channel.onmessage = (event: MessageEvent) => {
        if (isDataChangeMessage(event.data)) onChange();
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
      if (isDataChangePayload(event.newValue)) onChange();
    };
    window.addEventListener('storage', handler);
    return () => {
      window.removeEventListener('storage', handler);
    };
  }

  return () => {};
}
