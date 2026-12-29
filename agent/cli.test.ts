import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackup, createEmptyData } from '../src/domain';

const T0 = '2026-01-01T09:00:00.000Z';
const tsxCli = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const cliPath = path.resolve(process.cwd(), 'agent', 'cli.ts');
const tempDirs: string[] = [];

async function tempDataPath(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'life-galaxy-cli-'));
  tempDirs.push(dir);
  return path.join(dir, 'life-galaxy.json');
}

function buildEnv(dataPath: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  env.LIFE_GALAXY_DATA = dataPath;
  return env;
}

function runCli(dataPath: string, args: string[]) {
  return spawnSync(process.execPath, [tsxCli, cliPath, ...args], {
    cwd: process.cwd(),
    env: buildEnv(dataPath),
    encoding: 'utf8',
    timeout: 30000,
  });
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('agent CLI', () => {
  it(
    'supports overview, spheres/goals/tasks/notes/measurements commands and import',
    async () => {
      const dataPath = await tempDataPath();

      const overview = runCli(dataPath, ['overview', '--date', '2026-01-15']);
      expect(overview.status).toBe(0);
      expect(overview.stderr).toBe('');
      const overviewJson = JSON.parse(overview.stdout);
      expect(overviewJson.spheres).toHaveLength(6);
      expect(overviewJson.date).toBe('2026-01-15');

      const spheres = runCli(dataPath, ['spheres', 'list']);
      expect(spheres.status).toBe(0);
      const spheresJson = JSON.parse(spheres.stdout);
      expect(spheresJson).toHaveLength(6);
      expect(spheresJson.map((s: { name: string }) => s.name)).toContain('Здоровье');

      const goalAdd = runCli(dataPath, [
        'goals',
        'add',
        '--title',
        'Похудеть',
        '--sphere',
        'Здоровье',
        '--metric-type',
        'numeric',
        '--direction',
        'decrease',
        '--baseline',
        '100',
        '--target',
        '80',
      ]);
      expect(goalAdd.status, goalAdd.stderr).toBe(0);
      const goal = JSON.parse(goalAdd.stdout);
      expect(goal.title).toBe('Похудеть');
      expect(goal.metricType).toBe('numeric');

      const goalList = runCli(dataPath, ['goals', 'list', '--sphere', 'Здоровье']);
      expect(goalList.status).toBe(0);
      expect(JSON.parse(goalList.stdout)).toHaveLength(1);

      const measurement = runCli(dataPath, [
        'measurements',
        'add',
        '--goal-id',
        goal.id,
        '--value',
        '90',
        '--measured-on',
        '2026-01-15',
      ]);
      expect(measurement.status, measurement.stderr).toBe(0);
      const goalsAfter = runCli(dataPath, ['goals', 'list', '--sphere', 'Здоровье']);
      const goalsJson = JSON.parse(goalsAfter.stdout);
      expect(goalsJson[0].progress).toBe(50);

      const taskAdd = runCli(dataPath, [
        'tasks',
        'add',
        '--title',
        'Тренировка',
        '--date',
        '2026-01-15',
        '--goal-id',
        goal.id,
      ]);
      expect(taskAdd.status, taskAdd.stderr).toBe(0);
      const task = JSON.parse(taskAdd.stdout);
      expect(task.status).toBe('planned');

      const taskStatus = runCli(dataPath, ['tasks', 'status', '--id', task.id, '--status', 'done']);
      expect(taskStatus.status, taskStatus.stderr).toBe(0);
      expect(JSON.parse(taskStatus.stdout).status).toBe('done');
      const doneTasks = runCli(dataPath, ['tasks', 'list', '--status', 'done']);
      expect(JSON.parse(doneTasks.stdout)).toHaveLength(1);

      const noteAdd = runCli(dataPath, [
        'notes',
        'add',
        '--title',
        'Заметка',
        '--body',
        'Текст про тренировку',
      ]);
      expect(noteAdd.status, noteAdd.stderr).toBe(0);
      expect(JSON.parse(noteAdd.stdout).title).toBe('Заметка');
      const noteSearch = runCli(dataPath, ['notes', 'search', 'ТРЕНИРОВКУ']);
      expect(noteSearch.status).toBe(0);
      expect(JSON.parse(noteSearch.stdout)).toHaveLength(1);
      const notesList = runCli(dataPath, ['notes', 'list', '--query', 'заметка']);
      expect(JSON.parse(notesList.stdout)).toHaveLength(1);

      const state = runCli(dataPath, ['get']);
      expect(state.status).toBe(0);
      const stateJson = JSON.parse(state.stdout);
      expect(stateJson.format).toBe('life-galaxy-backup');
      expect(stateJson.data.goals).toHaveLength(1);

      const measurements = runCli(dataPath, ['measurements', 'list', '--goal-id', goal.id]);
      expect(measurements.status).toBe(0);
      expect(JSON.parse(measurements.stdout)).toHaveLength(1);

      // Import a valid backup file and verify the file-backed state changed.
      const importDir = path.dirname(dataPath);
      const importPath = path.join(importDir, 'import.json');
      const snapshot = createEmptyData();
      snapshot.spheres = [
        {
          id: 'cli-imp-sphere',
          name: 'Импорт CLI',
          description: '',
          color: '#1FAF5B',
          patternIndex: 0,
          archived: false,
          createdAt: T0,
          updatedAt: T0,
        },
      ];
      await writeFile(importPath, JSON.stringify(createBackup(snapshot, T0)), 'utf8');
      const imported = runCli(dataPath, ['import', importPath]);
      expect(imported.status, imported.stderr).toBe(0);
      expect(JSON.parse(imported.stdout)).toMatchObject({ ok: true });
      const afterImport = runCli(dataPath, ['spheres', 'list']);
      expect(JSON.parse(afterImport.stdout).map((s: { name: string }) => s.name)).toEqual([
        'Импорт CLI',
      ]);

      const onDisk = JSON.parse(await readFile(dataPath, 'utf8'));
      expect(onDisk.data.spheres[0].id).toBe('cli-imp-sphere');
    },
    60000,
  );

  it('prints help and exits 0 for --help/-h/help regardless of other args', async () => {
    const dataPath = await tempDataPath();
    for (const args of [
      ['--help'],
      ['--help', 'junk'],
      ['-h'],
      ['help'],
      ['no-such-command', '--help'],
      ['goals', 'add', '-h'],
    ]) {
      const result = runCli(dataPath, args);
      expect(result.status, `${args.join(' ')}: ${result.stderr}`).toBe(0);
      expect(result.stderr).toBe('');
      expect(result.stdout).toContain('Life Galaxy agent CLI');
      expect(result.stdout).toContain('overview');
      expect(result.stdout).toContain('import <file.json>');
      expect(existsSync(dataPath)).toBe(false);
    }

    const missing = runCli(dataPath, []);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toMatch(/Не указана команда/);
    expect(missing.stderr).toMatch(/--help/);
  }, 60000);

  it('writes errors to stderr and exits non-zero on invalid input', async () => {
    const dataPath = await tempDataPath();
    const before = runCli(dataPath, ['overview']);
    expect(before.status).toBe(0);
    const fileBefore = await readFile(dataPath, 'utf8');

    const badGoal = runCli(dataPath, ['goals', 'add', '--title', '   ', '--sphere', 'Здоровье']);
    expect(badGoal.status).toBe(1);
    expect(badGoal.stdout).toBe('');
    expect(badGoal.stderr).toMatch(/Ошибка:/);
    expect(await readFile(dataPath, 'utf8')).toBe(fileBefore);

    const unknown = runCli(dataPath, ['no-such-command']);
    expect(unknown.status).toBe(1);
    expect(unknown.stderr).toMatch(/Ошибка:/);
  }, 60000);
});
