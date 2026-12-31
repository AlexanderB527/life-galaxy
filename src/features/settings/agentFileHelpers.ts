import { validateBackup, type Backup } from '../../domain';

export type AgentFileContent =
  | { kind: 'empty' }
  | { kind: 'valid'; backup: Backup; raw: unknown }
  | { kind: 'invalid'; errors: string[] };

/** Classifies the text of an agent data file as empty, a valid backup, or invalid. */
export function classifyAgentFileContent(text: string): AgentFileContent {
  if (typeof text !== 'string' || text.trim() === '') return { kind: 'empty' };
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { kind: 'invalid', errors: ['Файл не является корректным JSON'] };
  }
  const validation = validateBackup(raw);
  if (!validation.ok) {
    return {
      kind: 'invalid',
      errors: validation.errors.length > 0 ? validation.errors : ['Файл не является резервной копией Life Galaxy'],
    };
  }
  if (validation.backup.schemaVersion === 2) {
    return { kind: 'invalid', errors: ['Для файла с обзорами используйте явный импорт JSON.'] };
  }
  return { kind: 'valid', backup: validation.backup, raw };
}

export function serializeBackupForAgent(backup: Backup): string {
  if (backup.schemaVersion === 2) {
    throw new Error('Для данных с сохранёнными обзорами используйте явный импорт и экспорт JSON.');
  }
  return JSON.stringify(backup, null, 2);
}

/** Deterministic JSON (object keys sorted recursively) used to compare data snapshots. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'null';
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(',')}}`;
}

export function formatSyncTime(date: Date = new Date()): string {
  return date.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

export function agentErrorText(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === 'string' && error.trim()) return error;
  return fallback;
}
