import { mkdir, readFile, rename, unlink, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  BACKUP_FORMAT,
  DEFAULT_SPHERE_PRESETS,
  SCHEMA_VERSION,
  newId,
  nowIso,
  validateBackup,
} from '../src/domain';
import type { Backup, DataSnapshot, Sphere } from '../src/domain';

export interface FileStoreOptions {
  /** Override the JSON data file path (defaults to LIFE_GALAXY_DATA or <repo>/data/life-galaxy.json). */
  dataPath?: string;
}

/** Resolves the agent data file path: LIFE_GALAXY_DATA env or <repo>/data/life-galaxy.json. */
export function resolveDataPath(env: NodeJS.ProcessEnv = process.env): string {
  const fromEnv = env.LIFE_GALAXY_DATA;
  if (typeof fromEnv === 'string' && fromEnv.trim() !== '') {
    return path.resolve(fromEnv);
  }
  const agentDir = path.dirname(fileURLToPath(import.meta.url));
  return path.join(path.resolve(agentDir, '..'), 'data', 'life-galaxy.json');
}

export function createFreshData(): DataSnapshot {
  const now = nowIso();
  const spheres: Sphere[] = DEFAULT_SPHERE_PRESETS.map((preset) => ({
    id: newId(),
    name: preset.name,
    description: preset.description,
    color: preset.color,
    patternIndex: preset.patternIndex,
    archived: false,
    createdAt: now,
    updatedAt: now,
  }));
  return {
    spheres,
    goals: [],
    measurements: [],
    tasks: [],
    habits: [],
    habitDays: [],
    notes: [],
  };
}

export function createFreshBackup(): Backup {
  return {
    format: BACKUP_FORMAT,
    schemaVersion: SCHEMA_VERSION,
    exportedAt: nowIso(),
    data: createFreshData(),
  };
}

/** Writes file content atomically via temp file + rename in the same directory. */
export async function writeFileAtomic(filePath: string, content: string): Promise<void> {
  const dir = path.dirname(filePath);
  await mkdir(dir, { recursive: true });
  const tmpPath = path.join(
    dir,
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`,
  );
  try {
    await writeFile(tmpPath, content, 'utf8');
    await rename(tmpPath, filePath);
  } catch (error) {
    try {
      await unlink(tmpPath);
    } catch {
      // Temp file may not exist or may already have been renamed.
    }
    throw error;
  }
}

function serializeBackup(backup: Backup): string {
  return `${JSON.stringify(backup, null, 2)}\n`;
}

/**
 * JSON-file backed store for AI agents. Always reads fresh from disk (no cache),
 * validates with the domain backup validator, and writes atomically.
 */
export class FileStore {
  readonly dataPath: string;
  private tail: Promise<void> = Promise.resolve();

  constructor(options: FileStoreOptions = {}) {
    this.dataPath = options.dataPath ?? resolveDataPath();
  }

  private enqueue<T>(task: () => Promise<T>): Promise<T> {
    const run = this.tail.then(task, task);
    this.tail = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  private async loadOrCreate(): Promise<Backup> {
    let text: string;
    try {
      text = await readFile(this.dataPath, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        const fresh = createFreshBackup();
        const validation = validateBackup(fresh);
        if (!validation.ok) {
          throw new Error(`Не удалось создать начальные данные: ${validation.errors.join('; ')}`);
        }
        await writeFileAtomic(this.dataPath, serializeBackup(fresh));
        return fresh;
      }
      throw error;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      throw new Error('Файл данных повреждён: некорректный JSON');
    }
    const validation = validateBackup(raw);
    if (!validation.ok) {
      throw new Error(`Файл данных не прошёл проверку: ${validation.errors.join('; ')}`);
    }
    return validation.backup;
  }

  /** Ensures the data file exists (creates a fresh 6-sphere profile if missing). */
  async ensureFile(): Promise<void> {
    await this.readBackup();
  }

  async readBackup(): Promise<Backup> {
    return this.enqueue(() => this.loadOrCreate());
  }

  async read(): Promise<DataSnapshot> {
    const backup = await this.readBackup();
    return backup.data;
  }

  private async writeUnlocked(data: DataSnapshot): Promise<Backup> {
    const backup: Backup = {
      format: BACKUP_FORMAT,
      schemaVersion: data.reviews?.length ? 2 : SCHEMA_VERSION,
      exportedAt: nowIso(),
      data,
    };
    const validation = validateBackup(backup);
    if (!validation.ok) {
      throw new Error(validation.errors.join('; '));
    }
    await writeFileAtomic(this.dataPath, serializeBackup(validation.backup));
    return validation.backup;
  }

  /** Validates the full snapshot before replacing the file atomically. */
  async write(data: DataSnapshot): Promise<Backup> {
    return this.enqueue(() => this.writeUnlocked(data));
  }

  /**
   * Reads the current snapshot, applies the mutation callback, validates the
   * result and writes atomically. Any thrown error leaves the file untouched.
   */
  async mutate<T>(mutator: (data: DataSnapshot) => T | Promise<T>): Promise<T> {
    return this.enqueue(async () => {
      const backup = await this.loadOrCreate();
      const data = backup.data;
      const result = await mutator(data);
      await this.writeUnlocked(data);
      return result;
    });
  }

  /** Replaces the whole state with a raw Backup JSON object; validates first. */
  async replace(raw: unknown): Promise<DataSnapshot> {
    return this.enqueue(async () => {
      const validation = validateBackup(raw);
      if (!validation.ok) {
        throw new Error(validation.errors.join('; '));
      }
      await writeFileAtomic(this.dataPath, serializeBackup(validation.backup));
      return validation.backup.data;
    });
  }
}
