import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createBackup, createEmptyData } from '../domain';
import type { Goal, Habit, Sphere, Task } from '../domain';
import { createRepository } from './repository';
import {
  DATA_CHANNEL_NAME,
  DATA_STORAGE_KEY,
  createTabSyncSender,
  getTabSyncSource,
  subscribeToDataChanges,
} from './tabSync';

const T0 = '2026-01-01T09:00:00.000Z';

class FakeBroadcastChannel {
  static channels = new Set<FakeBroadcastChannel>();
  readonly name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  closed = false;
  posted: unknown[] = [];

  constructor(name: string) {
    this.name = name;
    FakeBroadcastChannel.channels.add(this);
  }

  postMessage(data: unknown): void {
    this.posted.push(data);
    for (const channel of [...FakeBroadcastChannel.channels]) {
      if (channel !== this && !channel.closed && channel.name === this.name) {
        channel.onmessage?.({ data } as MessageEvent);
      }
    }
  }

  close(): void {
    this.closed = true;
    FakeBroadcastChannel.channels.delete(this);
  }

  static reset(): void {
    FakeBroadcastChannel.channels.clear();
  }
}

class FakeStorage {
  private data = new Map<string, string>();
  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }
  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
  removeItem(key: string): void {
    this.data.delete(key);
  }
}

function makeFakeWindow(): {
  fakeWindow: {
    addEventListener: (type: string, listener: (event: StorageEvent) => void) => void;
    removeEventListener: (type: string, listener: (event: StorageEvent) => void) => void;
  };
  dispatchStorage: (key: string, newValue: string | null) => void;
} {
  const listeners = new Map<string, Set<(event: StorageEvent) => void>>();
  const fakeWindow = {
    addEventListener(type: string, listener: (event: StorageEvent) => void) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(listener);
    },
    removeEventListener(type: string, listener: (event: StorageEvent) => void) {
      listeners.get(type)?.delete(listener);
    },
  };
  return {
    fakeWindow,
    dispatchStorage(key, newValue) {
      for (const listener of [...(listeners.get('storage') ?? [])]) {
        listener({ key, newValue } as StorageEvent);
      }
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  FakeBroadcastChannel.reset();
});

describe('tab sync via BroadcastChannel', () => {
  it('notifies subscribers on the life-galaxy-data channel and ignores unrelated messages', () => {
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
    expect(DATA_CHANNEL_NAME).toBe('life-galaxy-data');

    let calls = 0;
    const unsubscribe = subscribeToDataChanges(() => {
      calls += 1;
    });
    const sender = createTabSyncSender();

    sender.notify();
    expect(calls).toBe(1);
    expect([...FakeBroadcastChannel.channels].every((c) => c.name === DATA_CHANNEL_NAME)).toBe(true);

    sender.notify();
    expect(calls).toBe(2);

    const otherChannel = new BroadcastChannel('other-channel');
    otherChannel.postMessage({ type: 'data-changed' });
    expect(calls).toBe(2);

    const rawChannel = new BroadcastChannel(DATA_CHANNEL_NAME);
    rawChannel.postMessage({ type: 'something-else' });
    rawChannel.postMessage(null);
    rawChannel.postMessage('text');
    expect(calls).toBe(2);

    rawChannel.postMessage({ type: 'data-changed' });
    expect(calls).toBe(3);

    const senderChannel = [...FakeBroadcastChannel.channels].find(
      (channel) => channel.posted.length === 2,
    );
    expect(senderChannel?.posted[0]).toMatchObject({ type: 'data-changed' });
    expect(typeof (senderChannel?.posted[0] as { at?: unknown }).at).toBe('string');

    unsubscribe();
    sender.notify();
    expect(calls).toBe(3);
  });

  it('can ignore its own broadcasts while still receiving other sources', () => {
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
    const senderA = createTabSyncSender();
    const senderB = createTabSyncSender();
    expect(senderA.sourceId).not.toBe(senderB.sourceId);

    let calls = 0;
    const unsubscribe = subscribeToDataChanges(
      () => {
        calls += 1;
      },
      { ignoreSource: senderA.sourceId },
    );

    senderA.notify();
    expect(calls).toBe(0);
    senderB.notify();
    expect(calls).toBe(1);

    const rawChannel = new BroadcastChannel(DATA_CHANNEL_NAME);
    rawChannel.postMessage({ type: 'data-changed' });
    expect(calls).toBe(2);

    unsubscribe();
    rawChannel.close();
  });

  it('degrades to a safe no-op when no sync APIs exist', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    vi.stubGlobal('localStorage', undefined);
    vi.stubGlobal('window', undefined);

    let calls = 0;
    const unsubscribe = subscribeToDataChanges(() => {
      calls += 1;
    });
    expect(() => createTabSyncSender().notify()).not.toThrow();
    expect(calls).toBe(0);
    expect(() => unsubscribe()).not.toThrow();
  });
});

describe('tab sync fallback without BroadcastChannel', () => {
  it('uses localStorage storage events when BroadcastChannel is missing', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    const storage = new FakeStorage();
    vi.stubGlobal('localStorage', storage);
    const { fakeWindow, dispatchStorage } = makeFakeWindow();
    vi.stubGlobal('window', fakeWindow);

    let calls = 0;
    const unsubscribe = subscribeToDataChanges(() => {
      calls += 1;
    });
    const sender = createTabSyncSender();
    sender.notify();
    const raw = storage.getItem(DATA_STORAGE_KEY);
    expect(raw).not.toBeNull();
    expect(JSON.parse(raw as string)).toMatchObject({ type: 'data-changed' });

    // The browser fires `storage` in other tabs; simulate that delivery.
    dispatchStorage(DATA_STORAGE_KEY, raw);
    expect(calls).toBe(1);
    dispatchStorage('other-key', raw);
    expect(calls).toBe(1);
    dispatchStorage(DATA_STORAGE_KEY, 'not-json');
    expect(calls).toBe(1);
    dispatchStorage(DATA_STORAGE_KEY, JSON.stringify({ type: 'other' }));
    expect(calls).toBe(1);
    dispatchStorage(DATA_STORAGE_KEY, null);
    expect(calls).toBe(1);

    unsubscribe();
    dispatchStorage(DATA_STORAGE_KEY, raw);
    expect(calls).toBe(1);
  });

  it('falls back to storage events when BroadcastChannel construction throws', () => {
    class BrokenBroadcastChannel {
      constructor() {
        throw new Error('blocked');
      }
    }
    vi.stubGlobal('BroadcastChannel', BrokenBroadcastChannel);
    const storage = new FakeStorage();
    vi.stubGlobal('localStorage', storage);
    const { fakeWindow, dispatchStorage } = makeFakeWindow();
    vi.stubGlobal('window', fakeWindow);

    let calls = 0;
    const unsubscribe = subscribeToDataChanges(() => {
      calls += 1;
    });
    createTabSyncSender().notify();
    const raw = storage.getItem(DATA_STORAGE_KEY);
    expect(raw).not.toBeNull();
    dispatchStorage(DATA_STORAGE_KEY, raw);
    expect(calls).toBe(1);
    unsubscribe();
  });

  it('ignores localStorage failures (private mode / quota)', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    vi.stubGlobal('localStorage', {
      setItem() {
        throw new Error('quota exceeded');
      },
    });
    vi.stubGlobal('window', undefined);
    expect(() => createTabSyncSender().notify()).not.toThrow();
  });
});

describe('repository tab-sync notifications', () => {
  it('notifies after every successful mutation and not after failed import', async () => {
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
    const messages: unknown[] = [];
    const listener = new BroadcastChannel(DATA_CHANNEL_NAME);
    listener.onmessage = (event) => {
      messages.push(event.data);
    };
    const count = () => messages.length;

    const dbName = `life-galaxy-sync-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const repo = await createRepository({ dbName });
    expect(count()).toBe(0);

    const sphere: Sphere = {
      id: 's-sync',
      name: 'Сфера',
      description: '',
      color: '#80b7ff',
      patternIndex: 0,
      archived: false,
      createdAt: T0,
      updatedAt: T0,
    };
    await repo.put('spheres', sphere);
    expect(count()).toBe(1);

    const task: Task = {
      id: 't-sync',
      title: 'Задача',
      description: '',
      date: '2026-01-10',
      goalId: null,
      status: 'planned',
      history: [],
      createdAt: T0,
      updatedAt: T0,
    };
    await repo.putMany('tasks', [task]);
    expect(count()).toBe(2);

    await repo.remove('tasks', 't-sync');
    expect(count()).toBe(3);

    await repo.importBackup(createBackup(createEmptyData(), T0));
    expect(count()).toBe(4);

    await expect(repo.importBackup({ bad: true })).rejects.toThrow();
    expect(count()).toBe(4);

    await repo.put('spheres', sphere);
    await repo.put('habits', {
      id: 'h-sync',
      name: 'Привычка',
      description: '',
      modes: ['standard'],
      archived: false,
      createdAt: T0,
      updatedAt: T0,
    } satisfies Habit);
    await repo.put('goals', {
      id: 'g-sync',
      sphereId: 's-sync',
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
    } satisfies Goal);
    const beforeCascades = count();

    await repo.deleteGoalCascade('g-sync');
    expect(count()).toBe(beforeCascades + 1);
    await repo.deleteSphereCascade('s-sync');
    expect(count()).toBe(beforeCascades + 2);
    await repo.deleteHabitCascade('h-sync');
    expect(count()).toBe(beforeCascades + 3);

    expect(messages.every((message) => (message as { type?: string }).type === 'data-changed')).toBe(
      true,
    );
    listener.close();
  });

  it('exposes a repository source id so its own tab can ignore its broadcasts', async () => {
    vi.stubGlobal('BroadcastChannel', FakeBroadcastChannel);
    const dbName = `life-galaxy-sync-own-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const repo = await createRepository({ dbName });
    const sourceId = getTabSyncSource(repo);
    expect(typeof sourceId).toBe('string');
    expect((sourceId ?? '').length).toBeGreaterThan(0);

    let calls = 0;
    const unsubscribe = subscribeToDataChanges(
      () => {
        calls += 1;
      },
      { ignoreSource: sourceId },
    );

    const sphere: Sphere = {
      id: 's-own',
      name: 'Своя сфера',
      description: '',
      color: '#80b7ff',
      patternIndex: 0,
      archived: false,
      createdAt: T0,
      updatedAt: T0,
    };
    await repo.put('spheres', sphere);
    expect(calls).toBe(0);

    const otherRepo = await createRepository({ dbName: `${dbName}-other` });
    await otherRepo.put('spheres', { ...sphere, id: 's-other' });
    expect(calls).toBe(1);

    unsubscribe();
  });
});
