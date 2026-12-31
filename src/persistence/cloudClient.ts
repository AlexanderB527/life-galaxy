import { DEFAULT_SPHERE_PRESETS, validateBackup, type Backup, type DataSnapshot } from '../domain';

export const CLOUD_ORIGIN = 'https://d5dtkmg37pom11uf1gg7.pzzsjmlr.apigw.yandexcloud.net';
export const CLOUD_CHANGED = 'life-galaxy-cloud-changed';
const keyName = 'life-galaxy:cloud-key';
const syncName = 'life-galaxy:cloud-sync';

export function readCloudKey() {
  try { return localStorage.getItem(keyName) ?? ''; } catch { return ''; }
}

export function saveCloudKey(value: string) {
  if (value) localStorage.setItem(keyName, value);
  else localStorage.removeItem(keyName);
  window.dispatchEvent(new Event(CLOUD_CHANGED));
}

export async function cloudRequest(key: string, route: string, body?: unknown) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15_000);
  try {
    const response = await fetch(CLOUD_ORIGIN + route, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { Authorization: 'Bearer ' + key, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      cache: 'no-store',
      signal: controller.signal,
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result?.error ?? 'Сервис Life Galaxy недоступен.');
    return result;
  } finally {
    window.clearTimeout(timeout);
  }
}

type SyncState = { revision: string; fingerprint: string };

async function fingerprint(data: DataSnapshot) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}

function isFresh(data: DataSnapshot) {
  return data.spheres.length === DEFAULT_SPHERE_PRESETS.length &&
    data.spheres.every(sphere => !sphere.archived && DEFAULT_SPHERE_PRESETS.some(preset =>
      sphere.name === preset.name && sphere.color === preset.color && sphere.patternIndex === preset.patternIndex &&
      sphere.description === preset.description)) &&
    Object.entries(data).every(([name, records]) => name === 'spheres' || !records.length);
}

type SyncStore = {
  exportBackup: () => Promise<Backup>;
  importBackup: (raw: unknown, fromAgentFile?: boolean, expectedData?: DataSnapshot) => Promise<void>;
};

export async function syncLifeGalaxy(key: string, store: SyncStore) {
  const local = await store.exportBackup();
  const localFingerprint = await fingerprint(local.data);
  const remote = await cloudRequest(key, '/api/sync');
  const previous = JSON.parse(localStorage.getItem(syncName) ?? 'null') as SyncState | null;
  let next: SyncState;
  if (readCloudKey() !== key) return;
  if (!remote || previous?.revision === remote.revision) {
    if (remote && previous?.fingerprint === localFingerprint) return;
    const saved = await cloudRequest(key, '/api/sync', { revision: remote?.revision ?? null, backup: local });
    next = { revision: saved.revision, fingerprint: localFingerprint };
  } else {
    const checked = validateBackup(remote.backup);
    if (!checked.ok) throw new Error('Облачная копия не прошла проверку.');
    if (await fingerprint(checked.backup.data) !== localFingerprint) {
      if (!(previous?.fingerprint === localFingerprint || (!previous && isFresh(local.data)))) {
        throw new Error('Локальная и облачная копии изменились независимо. Обе сохранены.');
      }
      if (readCloudKey() !== key) return;
      await store.importBackup(checked.backup, false, local.data);
    }
    next = { revision: remote.revision, fingerprint: await fingerprint(checked.backup.data) };
  }
  if (readCloudKey() === key) localStorage.setItem(syncName, JSON.stringify(next));
}
