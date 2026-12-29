import { afterEach, describe, expect, it, vi } from 'vitest';
import { getBrowserStorageInfo, requestPersistentStorage } from './browserStorage';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('getBrowserStorageInfo', () => {
  it('reports unsupported when navigator or StorageManager is unavailable', async () => {
    vi.stubGlobal('navigator', undefined);
    expect(await getBrowserStorageInfo()).toEqual({
      supported: false,
      usage: null,
      quota: null,
      persisted: null,
    });
    expect(await requestPersistentStorage()).toBe(false);

    vi.stubGlobal('navigator', {});
    expect(await getBrowserStorageInfo()).toEqual({
      supported: false,
      usage: null,
      quota: null,
      persisted: null,
    });

    vi.stubGlobal('navigator', { storage: null });
    expect(await getBrowserStorageInfo()).toEqual({
      supported: false,
      usage: null,
      quota: null,
      persisted: null,
    });

    vi.stubGlobal('navigator', { storage: {} });
    expect(await getBrowserStorageInfo()).toEqual({
      supported: false,
      usage: null,
      quota: null,
      persisted: null,
    });
    expect(await requestPersistentStorage()).toBe(false);
  });

  it('reports usage, quota and persisted state when supported', async () => {
    const estimate = vi.fn(async () => ({ usage: 1234, quota: 99999 }));
    const persisted = vi.fn(async () => true);
    const persist = vi.fn(async () => true);
    vi.stubGlobal('navigator', { storage: { estimate, persisted, persist } });

    expect(await getBrowserStorageInfo()).toEqual({
      supported: true,
      usage: 1234,
      quota: 99999,
      persisted: true,
    });
    expect(await requestPersistentStorage()).toBe(true);
    expect(estimate).toHaveBeenCalledTimes(1);
    expect(persisted).toHaveBeenCalledTimes(1);
    expect(persist).toHaveBeenCalledTimes(1);
  });

  it('handles missing methods, rejections and non-boolean results safely', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        estimate: vi.fn(async () => {
          throw new Error('estimate failed');
        }),
        persisted: vi.fn(async () => false),
      },
    });
    expect(await getBrowserStorageInfo()).toEqual({
      supported: true,
      usage: null,
      quota: null,
      persisted: false,
    });
    expect(await requestPersistentStorage()).toBe(false);

    vi.stubGlobal('navigator', {
      storage: {
        estimate: vi.fn(async () => ({ usage: 10 })),
        persisted: vi.fn(async () => {
          throw new Error('persisted failed');
        }),
        persist: vi.fn(async () => false),
      },
    });
    expect(await getBrowserStorageInfo()).toEqual({
      supported: true,
      usage: 10,
      quota: null,
      persisted: null,
    });
    expect(await requestPersistentStorage()).toBe(false);

    vi.stubGlobal('navigator', {
      storage: {
        persist: vi.fn(async () => {
          throw new Error('persist denied');
        }),
      },
    });
    expect(await getBrowserStorageInfo()).toEqual({
      supported: true,
      usage: null,
      quota: null,
      persisted: null,
    });
    expect(await requestPersistentStorage()).toBe(false);
  });

  it('rejects non-finite numbers and non-object estimates', async () => {
    vi.stubGlobal('navigator', {
      storage: {
        estimate: vi.fn(async () => ({ usage: Number.NaN, quota: Number.POSITIVE_INFINITY })),
        persisted: vi.fn(async () => true),
      },
    });
    expect(await getBrowserStorageInfo()).toEqual({
      supported: true,
      usage: null,
      quota: null,
      persisted: true,
    });

    vi.stubGlobal('navigator', {
      storage: {
        estimate: vi.fn(async () => null),
        persisted: vi.fn(async () => 'yes'),
      },
    });
    expect(await getBrowserStorageInfo()).toEqual({
      supported: true,
      usage: null,
      quota: null,
      persisted: null,
    });
  });
});
