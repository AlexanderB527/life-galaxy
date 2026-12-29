import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';

/**
 * Result of attempting to export the JSON backup:
 * - 'shared': native Android — file written to app cache and handed to the system share sheet
 *   (user picks "Save to Files"/Drive/etc.).
 * - 'web': not a native platform — caller keeps its existing Blob + <a download> fallback.
 * Throws an Error with a Russian message if the native export fails.
 */
export type BackupSaveResult = 'shared' | 'web';

/** Keeps the backup file name a safe single path segment ending with ".json". */
export function normalizeBackupFileName(filename: string): string {
  const base = (typeof filename === 'string' ? filename : '').split(/[\\/]/).pop() ?? '';
  let safe = base
    .trim()
    .replace(/[^A-Za-z0-9._-]/g, '-')
    .replace(/\.{2,}/g, '.')
    .replace(/^[.-]+/, '')
    .replace(/-+/g, '-');
  if (!safe) safe = 'life-galaxy-backup';
  if (!safe.toLowerCase().endsWith('.json')) safe += '.json';
  return safe;
}

/**
 * Saves the backup JSON on Android (Capacitor) and opens the system share sheet so the user can
 * store/send the file. No network access and no user data leaves the device unless the user
 * explicitly picks a destination in the share sheet.
 *
 * On web/PWA returns 'web' immediately without touching Filesystem/Share.
 */
export async function saveBackupJson(filename: string, json: string): Promise<BackupSaveResult> {
  if (!Capacitor.isNativePlatform()) {
    return 'web';
  }
  if (typeof json !== 'string' || json.length === 0) {
    throw new Error('Некорректные данные резервной копии');
  }

  const safeName = normalizeBackupFileName(filename);
  const path = `backups/${safeName}`;
  const written = await Filesystem.writeFile({
    path,
    data: json,
    directory: Directory.Cache,
    encoding: Encoding.UTF8,
    recursive: true,
  });

  let fileUri = typeof written.uri === 'string' && written.uri.startsWith('file://') ? written.uri : '';
  if (!fileUri) {
    const resolved = await Filesystem.getUri({ path, directory: Directory.Cache });
    fileUri = resolved.uri;
  }
  if (!fileUri.startsWith('file://')) {
    throw new Error('Не удалось подготовить файл резервной копии для отправки');
  }

  await Share.share({
    title: safeName,
    text: 'Резервная копия Life Galaxy (JSON)',
    files: [fileUri],
    dialogTitle: 'Сохранить или отправить резервную копию',
  });

  return 'shared';
}
