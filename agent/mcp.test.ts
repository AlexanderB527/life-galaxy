import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, describe, expect, it } from 'vitest';
import { createBackup, createEmptyData } from '../src/domain';
import type { Backup } from '../src/domain';

const T0 = '2026-01-01T09:00:00.000Z';
const tsxCli = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const serverPath = path.resolve(process.cwd(), 'agent', 'mcp-server.ts');
const tempDirs: string[] = [];

const EXPECTED_TOOLS = [
  'get_overview',
  'get_state',
  'list_spheres',
  'list_goals',
  'list_measurements',
  'list_tasks',
  'list_habits',
  'get_habit_day',
  'list_notes',
  'quarter_review',
  'create_sphere',
  'update_sphere',
  'archive_sphere',
  'delete_sphere',
  'create_goal',
  'update_goal',
  'delete_goal',
  'add_measurement',
  'update_measurement',
  'delete_measurement',
  'create_task',
  'set_task_status',
  'reschedule_task',
  'delete_task',
  'create_habit',
  'update_habit',
  'delete_habit',
  'set_habit_mode',
  'set_habit_mark',
  'create_note',
  'update_note',
  'delete_note',
  'import_state',
];

async function tempDataPath(): Promise<string> {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'life-galaxy-mcp-'));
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

async function connectServer(dataPath: string): Promise<{
  client: Client;
  transport: StdioClientTransport;
  close: () => Promise<void>;
}> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [tsxCli, serverPath],
    cwd: process.cwd(),
    env: buildEnv(dataPath),
    stderr: 'pipe',
  });
  const client = new Client({ name: 'life-galaxy-test-client', version: '1.0.0' });
  await client.connect(transport);
  return {
    client,
    transport,
    close: async () => {
      try {
        await client.close();
      } catch {
        // Already closed.
      }
    },
  };
}

interface ParsedToolResult {
  text: string;
  json: any;
  isError: boolean;
}

async function call(
  client: Client,
  name: string,
  args: Record<string, unknown> = {},
): Promise<ParsedToolResult> {
  const result = (await client.callTool({ name, arguments: args })) as {
    content?: Array<{ type?: string; text?: string }>;
    isError?: boolean;
  };
  const textEntry = (result.content ?? []).find((entry) => entry.type === 'text');
  const text = typeof textEntry?.text === 'string' ? textEntry.text : '';
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { text, json, isError: result.isError === true };
}

async function callOk(client: Client, name: string, args: Record<string, unknown> = {}) {
  const result = await call(client, name, args);
  expect(result.isError, `${name} failed: ${result.text}`).toBe(false);
  return result;
}

afterEach(async () => {
  for (const dir of tempDirs.splice(0)) {
    await rm(dir, { recursive: true, force: true });
  }
});

describe('MCP server over stdio', () => {
  it(
    'initializes, lists tools, and supports the full create/read/update/delete scenario',
    async () => {
      const dataPath = await tempDataPath();
      const { client, close } = await connectServer(dataPath);
      try {
        const listed = await client.listTools();
        const names = listed.tools.map((tool) => tool.name);
        for (const expected of EXPECTED_TOOLS) {
          expect(names, `missing tool ${expected}`).toContain(expected);
        }
        for (const tool of listed.tools) {
          expect(tool.description?.trim().length ?? 0).toBeGreaterThan(0);
        }

        const spheres = (await callOk(client, 'list_spheres')).json as Array<{
          id: string;
          name: string;
        }>;
        expect(spheres).toHaveLength(6);
        const health = spheres.find((s) => s.name === 'Здоровье');
        expect(health).toBeDefined();
        const freshFile = JSON.parse(await readFile(dataPath, 'utf8')) as Backup;
        expect(freshFile.format).toBe('life-galaxy-backup');
        expect(freshFile.data.spheres).toHaveLength(6);

        const overviewFresh = (await callOk(client, 'get_overview', { date: '2026-01-15' })).json;
        expect(overviewFresh.spheres).toHaveLength(6);
        expect(overviewFresh.tasksToday).toEqual([]);

        const goal = (await callOk(client, 'create_goal', {
          title: 'Похудеть',
          sphereId: 'Здоровье',
          metricType: 'numeric',
          direction: 'decrease',
          baseline: 100,
          target: 80,
          unit: 'кг',
        })).json;
        expect(goal.sphereId).toBe(health?.id);
        expect(goal.id).toBeTruthy();

        const goalsBefore = (await callOk(client, 'list_goals', { sphere: 'Здоровье' })).json as Array<{
          id: string;
          progress: number | null;
        }>;
        expect(goalsBefore.find((g) => g.id === goal.id)?.progress).toBeNull();

        const measurement = (await callOk(client, 'add_measurement', {
          goalId: goal.id,
          value: 90,
          measuredOn: '2026-01-15',
          comment: 'Утро',
        })).json;
        expect(measurement.goalId).toBe(goal.id);

        const goalsAfter = (await callOk(client, 'list_goals', { sphere: 'Здоровье' })).json as Array<{
          id: string;
          progress: number | null;
        }>;
        expect(goalsAfter.find((g) => g.id === goal.id)?.progress).toBe(50);
        const measurements = (await callOk(client, 'list_measurements', { goalId: goal.id })).json;
        expect(measurements).toHaveLength(1);

        const task = (await callOk(client, 'create_task', {
          title: 'Тренировка',
          date: '2026-01-15',
          goalId: goal.id,
        })).json;
        expect(task.sphereId).toBe(health?.id);
        const doneTask = (await callOk(client, 'set_task_status', {
          id: task.id,
          status: 'done',
        })).json;
        expect(doneTask.status).toBe('done');

        const rescheduleDone = await call(client, 'reschedule_task', {
          id: task.id,
          date: '2026-01-16',
        });
        expect(rescheduleDone.isError).toBe(true);
        expect(rescheduleDone.text).toContain('Выполненную задачу нельзя переносить');

        const task2 = (await callOk(client, 'create_task', {
          title: 'Прогулка',
          date: '2026-01-15',
          sphereId: 'Здоровье',
        })).json;
        const moved = (await callOk(client, 'reschedule_task', {
          id: task2.id,
          date: '2026-01-16',
        })).json;
        expect(moved.date).toBe('2026-01-16');
        expect(moved.history[0]).toMatchObject({
          type: 'reschedule',
          fromDate: '2026-01-15',
          toDate: '2026-01-16',
        });
        const doneList = (await callOk(client, 'list_tasks', { status: 'done' })).json;
        expect(doneList).toHaveLength(1);

        const habit = (await callOk(client, 'create_habit', {
          name: 'Вода',
          modes: ['minimal', 'standard', 'intense'],
        })).json;
        const marked = (await callOk(client, 'set_habit_mark', {
          date: '2026-01-15',
          habitId: habit.id,
          completed: true,
        })).json;
        expect(marked.completedHabitIds).toEqual([habit.id]);
        const mode = (await callOk(client, 'set_habit_mode', {
          date: '2026-01-15',
          mode: 'intense',
        })).json;
        expect(mode.mode).toBe('intense');
        const habitDay = (await callOk(client, 'get_habit_day', { date: '2026-01-15' })).json;
        expect(habitDay).toMatchObject({ mode: 'intense', completedHabitIds: [habit.id] });
        const habits = (await callOk(client, 'list_habits')).json;
        expect(habits).toHaveLength(1);

        const note = (await callOk(client, 'create_note', {
          title: 'Заметка',
          body: 'Текст про тренировку',
          goalId: goal.id,
        })).json;
        expect(note.goalId).toBe(goal.id);
        const notes = (await callOk(client, 'list_notes', { query: 'ТРЕНИРОВКУ' })).json;
        expect(notes).toHaveLength(1);

        const overview = (await callOk(client, 'get_overview', { date: '2026-01-15' })).json;
        expect(overview.tasksToday.map((t: { id: string }) => t.id)).toEqual([task.id]);
        expect(overview.tasksToday[0].status).toBe('done');
        expect(overview.tasksToday[0].sphereId).toBe(health?.id);
        expect(overview.habitDay.mode).toBe('intense');
        expect(overview.habits[0]).toMatchObject({ applicable: true, completed: true });
        expect(overview.recentNotes[0].id).toBe(note.id);
        const overviewGoal = overview.goals.find((g: { id: string }) => g.id === goal.id);
        expect(overviewGoal.progress).toBe(50);

        const review = (await callOk(client, 'quarter_review', { year: 2026, quarter: 1 })).json;
        expect(review.taskStats).toMatchObject({ planned: 1, done: 1, cancelled: 0, active: 2, percent: 50 });
        expect(review.goals[0]).toMatchObject({ id: goal.id, progress: 50 });

        const state = (await callOk(client, 'get_state')).json as Backup;
        expect(state.format).toBe('life-galaxy-backup');
        expect(state.data.spheres.some((s) => s.name === 'Здоровье')).toBe(true);
        const onDisk = JSON.parse(await readFile(dataPath, 'utf8')) as Backup;
        expect(onDisk.data.goals).toHaveLength(1);
        expect(onDisk.data.notes).toHaveLength(1);
      } finally {
        await close();
      }

      // Second server process sees persisted data from the same data file.
      const second = await connectServer(dataPath);
      try {
        const persistedNotes = (await callOk(second.client, 'list_notes', { query: 'тренировку' })).json;
        expect(persistedNotes).toHaveLength(1);
        const persistedGoals = (await callOk(second.client, 'list_goals')).json as Array<{
          progress: number | null;
        }>;
        expect(persistedGoals[0].progress).toBe(50);
        const overview = (await callOk(second.client, 'get_overview', { date: '2026-01-15' })).json;
        expect(overview.totals.goals).toBe(1);
      } finally {
        await second.close();
      }
    },
    60000,
  );

  it(
    'returns isError for invalid input without changing the file and supports import_state',
    async () => {
      const dataPath = await tempDataPath();
      const { client, close } = await connectServer(dataPath);
      try {
        const before = JSON.parse(await readFile(dataPath, 'utf8')) as Backup;
        const beforeText = await readFile(dataPath, 'utf8');

        // Schema validation error (missing required title).
        const missingTitle = await call(client, 'create_goal', { sphereId: 'Здоровье' });
        expect(missingTitle.isError).toBe(true);
        expect(missingTitle.text.length).toBeGreaterThan(0);

        // Domain validation error (baseline === target).
        const invalidGoal = await call(client, 'create_goal', {
          title: 'Плохая цель',
          sphereId: 'Здоровье',
          metricType: 'numeric',
          baseline: 50,
          target: 50,
        });
        expect(invalidGoal.isError).toBe(true);
        expect(invalidGoal.text).toMatch(/больше|меньше/);

        // Unknown id mutation.
        const unknownDelete = await call(client, 'delete_task', { id: 'missing' });
        expect(unknownDelete.isError).toBe(true);

        // Invalid import must not touch the file.
        const invalidImport = await call(client, 'import_state', {
          backup: { format: 'wrong', schemaVersion: 1, exportedAt: T0, data: {} },
        });
        expect(invalidImport.isError).toBe(true);
        expect(await readFile(dataPath, 'utf8')).toBe(beforeText);
        const stateAfterErrors = (await callOk(client, 'get_state')).json as Backup;
        expect(stateAfterErrors.data).toEqual(before.data);

        // Valid import passed directly as the tool arguments (no wrapper).
        const snapshot = createEmptyData();
        snapshot.spheres = [
          {
            id: 'imp-1',
            name: 'Импорт',
            description: 'Из агента',
            color: '#1FAF5B',
            patternIndex: 0,
            archived: false,
            createdAt: T0,
            updatedAt: T0,
          },
        ];
        snapshot.notes = [
          {
            id: 'imp-note',
            title: 'Импортированная заметка',
            body: 'Текст',
            sphereId: 'imp-1',
            goalId: null,
            createdAt: T0,
            updatedAt: T0,
          },
        ];
        const backup = createBackup(snapshot, T0);
        const imported = await callOk(client, 'import_state', backup as unknown as Record<string, unknown>);
        expect(imported.json).toMatchObject({ ok: true });
        const spheresAfter = (await callOk(client, 'list_spheres')).json as Array<{ name: string }>;
        expect(spheresAfter.map((s) => s.name)).toEqual(['Импорт']);
        const notesAfter = (await callOk(client, 'list_notes', {})).json as Array<{ id: string }>;
        expect(notesAfter.map((n) => n.id)).toEqual(['imp-note']);
        const onDisk = JSON.parse(await readFile(dataPath, 'utf8')) as Backup;
        expect(onDisk.data.spheres[0].name).toBe('Импорт');
      } finally {
        await close();
      }
    },
    60000,
  );
});
