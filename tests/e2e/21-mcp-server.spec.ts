import { test, expect } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { existsSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';

const TSX_CLI = join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const SERVER = join(process.cwd(), 'agent', 'mcp-server.ts');

interface ToolResponse {
  isError: boolean;
  text: string;
  json: Record<string, unknown> | unknown[] | null;
}

async function startClient(dataPath: string): Promise<{ client: Client; transport: StdioClientTransport }> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (typeof value === 'string') env[key] = value;
  }
  env.LIFE_GALAXY_DATA = dataPath;
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [TSX_CLI, SERVER],
    cwd: process.cwd(),
    env,
    stderr: 'pipe',
  });
  const client = new Client({ name: 'life-galaxy-qa', version: '1.0.0' });
  await client.connect(transport);
  return { client, transport };
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}): Promise<ToolResponse> {
  const result = (await client.callTool({ name, arguments: args })) as {
    isError?: boolean;
    content: Array<{ type: string; text?: string }>;
  };
  const text = result.content.find((item) => item.type === 'text')?.text ?? '';
  const isError = result.isError === true;
  let json: Record<string, unknown> | unknown[] | null = null;
  if (!isError) json = JSON.parse(text) as Record<string, unknown> | unknown[];
  return { isError, text, json };
}

function asObj(value: unknown): Record<string, unknown> {
  expect(value && typeof value === 'object' && !Array.isArray(value)).toBe(true);
  return value as Record<string, unknown>;
}

test.describe('v2.0: независимая проверка MCP-сервера (stdio)', () => {
  test.beforeEach(({}, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome', 'MCP stdio проверяется один раз');
  });

  test('initialize, tools/list, CRUD-цепочка, прогресс 50%, quarter_review, ошибки без порчи файла, рестарт', async () => {
    test.setTimeout(90_000);
    const dir = join(process.cwd(), 'test-results');
    mkdirSync(dir, { recursive: true });
    const dataPath = join(dir, `mcp-qa-${Date.now()}-${Math.floor(Math.random() * 1e6)}.json`);
    rmSync(dataPath, { force: true });
    let client: Client | null = null;
    try {
      ({ client } = await startClient(dataPath));
      const tools = (await client.listTools()).tools.map((tool) => tool.name);
      for (const expected of [
        'get_overview', 'get_state', 'list_spheres', 'list_goals', 'list_tasks', 'list_habits',
        'list_notes', 'quarter_review', 'create_sphere', 'create_goal', 'add_measurement',
        'create_task', 'set_task_status', 'reschedule_task', 'create_habit', 'set_habit_mode',
        'set_habit_mark', 'create_note', 'update_goal', 'delete_goal', 'import_state',
      ]) {
        expect(tools, `tool ${expected}`).toContain(expected);
      }
      // fresh seed: 6 spheres
      const overview0 = asObj((await call(client, 'get_overview', { date: '2026-12-15' })).json);
      const spheres0 = overview0.spheres as Array<Record<string, unknown>>;
      expect(spheres0.map((s) => s.name)).toEqual([
        'Здоровье', 'Карьера и финансы', 'Личностный рост', 'Отдых', 'Отношения', 'Семья',
      ]);
      expect((overview0.totals as Record<string, unknown>).spheres).toBe(6);
      expect(existsSync(dataPath), 'agent data file created').toBe(true);

      const sphere = asObj((await call(client, 'create_sphere', { name: 'QA сфера MCP', description: 'Синтетика' })).json);
      const sphereId = String(sphere.id);
      expect(sphere.name).toBe('QA сфера MCP');

      const goal = asObj((await call(client, 'create_goal', {
        title: 'QA цель MCP', sphereId, metricType: 'numeric', direction: 'decrease',
        baseline: 100, target: 80, horizon: 'year', description: 'Синтетическая цель',
      })).json);
      const goalId = String(goal.id);
      expect(goal.horizon).toBe('year');
      const child = asObj((await call(client, 'create_goal', { title: 'QA подцель MCP', parentId: goalId })).json);
      expect(child.horizon).toBe('quarter');
      expect(child.parentId).toBe(goalId);

      await call(client, 'add_measurement', { goalId, value: 90, measuredOn: '2026-12-10', comment: 'Замер QA' });
      const overview1 = asObj((await call(client, 'get_overview', { date: '2026-12-15' })).json);
      const goalView = (overview1.goals as Array<Record<string, unknown>>).find((g) => g.id === goalId)!;
      expect(goalView.progress).toBe(50);
      expect(goalView.overachieved).toBe(false);

      const task = asObj((await call(client, 'create_task', { title: 'QA задача MCP', date: '2026-12-15', goalId })).json);
      const taskId = String(task.id);
      expect(task.sphereId ?? task.goalId).toBeTruthy();
      const done = asObj((await call(client, 'set_task_status', { id: taskId, status: 'done' })).json);
      expect(done.status).toBe('done');
      await call(client, 'create_task', { title: 'QA задача 2 MCP', date: '2026-12-15', sphereId });
      const moved = asObj((await call(client, 'create_task', { title: 'QA перенос MCP', date: '2026-12-15' })).json);
      const rescheduled = asObj((await call(client, 'reschedule_task', { id: String(moved.id), date: '2026-12-16' })).json);
      expect(rescheduled.date).toBe('2026-12-16');
      const review = asObj((await call(client, 'quarter_review', { year: 2026, quarter: 4 })).json);
      expect((review.taskStats as Record<string, unknown>).done).toBe(1);
      expect((review.taskStats as Record<string, unknown>).percent).toBe(50);
      expect((review.goals as Array<Record<string, unknown>>).some((g) => g.id === goalId && g.progress === 50)).toBe(true);

      const habit = asObj((await call(client, 'create_habit', { name: 'QA привычка MCP', modes: ['standard'] })).json);
      const habitId = String(habit.id);
      await call(client, 'set_habit_mode', { date: '2026-12-15', mode: 'standard' });
      const marked = asObj((await call(client, 'set_habit_mark', { date: '2026-12-15', habitId, completed: true })).json);
      expect(marked.completedHabitIds as string[]).toContain(habitId);

      const note = asObj((await call(client, 'create_note', { title: 'QA заметка MCP', body: 'Текст заметки QA', goalId })).json);
      const noteId = String(note.id);
      const notes = (await call(client, 'list_notes', { query: 'заметка qa' })).json as Array<Record<string, unknown>>;
      expect(notes.map((n) => n.id)).toContain(noteId);
      const updatedNote = asObj((await call(client, 'update_note', { id: noteId, body: 'Обновлённый текст QA' })).json);
      expect(updatedNote.body).toBe('Обновлённый текст QA');

      // невалидные вызовы: isError, файл не изменён
      const beforeInvalid = readFileSync(dataPath, 'utf8');
      const invalidCalls: Array<[string, Record<string, unknown>]> = [
        ['create_goal', { title: '   ', sphereId }],
        ['create_sphere', { name: '   ' }],
        ['add_measurement', { goalId, value: 95, measuredOn: '2026-13-40' }],
        ['set_task_status', { id: taskId, status: 'unknown' }],
        ['reschedule_task', { id: taskId, date: '2026-12-17' }],
        ['update_goal', { id: goalId, horizon: 'quarter', parentId: String(child.id) }],
        ['import_state', { backup: { format: 'bad', schemaVersion: 1, exportedAt: 'x', data: {} } }],
      ];
      for (const [name, args] of invalidCalls) {
        const res = await call(client, name, args);
        expect(res.isError, `${name} invalid -> isError`).toBe(true);
        expect(res.text.length, `${name} error text`).toBeGreaterThan(0);
      }
      expect(readFileSync(dataPath, 'utf8'), 'invalid calls must not modify file').toBe(beforeInvalid);

      const edited = asObj((await call(client, 'update_goal', { id: goalId, title: 'QA цель MCP (ред.)' })).json);
      expect(edited.title).toBe('QA цель MCP (ред.)');
      const archived = asObj((await call(client, 'archive_sphere', { id: sphereId })).json);
      expect(archived.archived).toBe(true);

      // рестарт сервера видит сохранённые данные
      await client.close();
      client = null;
      ({ client } = await startClient(dataPath));
      const state = asObj((await call(client, 'get_state')).json);
      expect(state.format).toBe('life-galaxy-backup');
      const data = asObj(state.data);
      expect((data.spheres as unknown[]).length).toBe(7);
      expect((data.goals as Array<Record<string, unknown>>).map((g) => g.title)).toContain('QA цель MCP (ред.)');
      expect((data.measurements as unknown[]).length).toBe(1);
      expect((data.tasks as unknown[]).length).toBe(3);
      expect((data.habits as unknown[]).length).toBe(1);
      expect((data.notes as unknown[]).length).toBe(1);

      // удаление: задача/заметка/привычка/цель каскадом
      await call(client, 'delete_task', { id: String(moved.id) });
      await call(client, 'delete_note', { id: noteId });
      await call(client, 'delete_habit', { id: habitId });
      await call(client, 'delete_goal', { id: goalId });
      const dataAfter = asObj(asObj((await call(client, 'get_state')).json).data);
      expect((dataAfter.goals as unknown[]).length).toBe(0);
      expect((dataAfter.measurements as unknown[]).length).toBe(0);
      expect((dataAfter.tasks as unknown[]).length).toBe(1);
      expect((dataAfter.notes as unknown[]).length).toBe(0);
      expect((dataAfter.habits as unknown[]).length).toBe(0);
    } finally {
      if (client) await client.close().catch(() => undefined);
      rmSync(dataPath, { force: true });
    }
  });
});
