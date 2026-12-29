import { describe, expect, it } from 'vitest';
import { normalizeBackupFileName, saveBackupJson } from './backupFiles';

describe('normalizeBackupFileName', () => {
  it('keeps a plain backup filename unchanged', () => {
    expect(normalizeBackupFileName('life-galaxy-backup-2026-12-29.json')).toBe('life-galaxy-backup-2026-12-29.json');
  });

  it('appends .json when missing', () => {
    expect(normalizeBackupFileName('backup')).toBe('backup.json');
  });

  it('strips directory components and traversal segments', () => {
    expect(normalizeBackupFileName('../../etc/passwd')).toBe('passwd.json');
    expect(normalizeBackupFileName('C:\\temp\\backup.json')).toBe('backup.json');
    expect(normalizeBackupFileName('../..')).toBe('life-galaxy-backup.json');
  });

  it('replaces unsafe characters and handles empty input', () => {
    expect(normalizeBackupFileName('мой бэкап (1).json')).toBe('1-.json');
    expect(normalizeBackupFileName('')).toBe('life-galaxy-backup.json');
    expect(normalizeBackupFileName('   ')).toBe('life-galaxy-backup.json');
  });
});

describe('saveBackupJson (web mode)', () => {
  it('returns web fallback indicator without native calls in non-native environment', async () => {
    await expect(saveBackupJson('backup.json', '{"a":1}')).resolves.toBe('web');
  });
});
