import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { FileStore } from './fileStore';
import { AgentTools } from './tools';

type ToolResult = {
  content: Array<{ type: 'text'; text: string }>;
  isError?: boolean;
};

function ok(value: unknown): ToolResult {
  return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}

function fail(error: unknown): ToolResult {
  return {
    content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }],
    isError: true,
  };
}

const horizonSchema = z.enum(['global', 'year', 'quarter', 'month', 'week', 'day']);
const goalStatusSchema = z.enum(['active', 'completed', 'archived', 'reserve']);
const goalMetricSchema = z.enum(['numeric', 'stages']);
const directionSchema = z.enum(['increase', 'decrease']);
const taskStatusSchema = z.enum(['planned', 'done', 'cancelled']);
const habitModeSchema = z.enum(['minimal', 'standard', 'intense']);
const stageSchema = z.object({
  id: z.string().optional(),
  title: z.string(),
  completed: z.boolean().optional(),
});

const goalFields = {
  sphereId: z.string().optional(),
  sphere: z.string().optional(),
  parentId: z.string().nullable().optional(),
  horizon: horizonSchema.optional(),
  description: z.string().optional(),
  reason: z.string().optional(),
  startState: z.string().optional(),
  targetState: z.string().optional(),
  metricType: goalMetricSchema.optional(),
  unit: z.string().optional(),
  direction: directionSchema.optional(),
  baseline: z.number().nullable().optional(),
  target: z.number().nullable().optional(),
  stages: z.array(stageSchema).optional(),
  startDate: z.string().nullable().optional(),
  targetDate: z.string().nullable().optional(),
  status: goalStatusSchema.optional(),
};

export function createAgentServer(store: FileStore): McpServer {
  const tools = new AgentTools(store);
  const server = new McpServer({ name: 'life-galaxy', version: '1.0.0' });

  const reg = (
    name: string,
    description: string,
    inputSchema: z.ZodRawShape | undefined,
    handler: (args: Record<string, unknown>) => Promise<unknown>,
  ) => {
    const callback = async (args: unknown): Promise<ToolResult> => {
      try {
        return ok(await handler((args ?? {}) as Record<string, unknown>));
      } catch (error) {
        return fail(error);
      }
    };
    if (inputSchema) {
      server.registerTool(name, { description, inputSchema }, callback as never);
    } else {
      server.registerTool(name, { description }, callback as never);
    }
  };

  // ----- Reading -----
  reg('get_overview', 'Краткий обзор: сферы, цели с прогрессом, задачи на дату, привычки и последние заметки', { date: z.string().optional() }, (args) =>
    tools.getOverview({ date: args.date as string | undefined }),
  );
  reg('get_state', 'Получить полный снимок данных в формате Backup (для чтения/резервной копии)', undefined, () =>
    tools.getState(),
  );
  reg('list_spheres', 'Список сфер жизни (id, название, описание, цвет, архивность)', { includeArchived: z.boolean().optional() }, (args) =>
    tools.listSpheres({ includeArchived: args.includeArchived as boolean | undefined }),
  );
  reg('list_goals', 'Список целей с прогрессом; фильтры: sphere (id или точное имя), sphereId, status', {
    sphere: z.string().optional(),
    sphereId: z.string().optional(),
    status: goalStatusSchema.optional(),
  }, (args) =>
    tools.listGoals({
      sphere: args.sphere as string | undefined,
      sphereId: args.sphereId as string | undefined,
      status: args.status as never,
    }),
  );
  reg('list_measurements', 'История измерений цели (по возрастанию даты) или все измерения', { goalId: z.string().optional() }, (args) =>
    tools.listMeasurements({ goalId: args.goalId as string | undefined }),
  );
  reg('list_tasks', 'Список задач; фильтры: date, from, to, status, goalId, sphereId/sphere', {
    date: z.string().optional(),
    from: z.string().optional(),
    to: z.string().optional(),
    status: taskStatusSchema.optional(),
    goalId: z.string().optional(),
    sphereId: z.string().optional(),
    sphere: z.string().optional(),
  }, (args) => tools.listTasks(args as never));
  reg('list_habits', 'Список привычек (имя, описание, режимы, архивность)', { includeArchived: z.boolean().optional() }, (args) =>
    tools.listHabits({ includeArchived: args.includeArchived as boolean | undefined }),
  );
  reg('get_habit_day', 'День привычек на дату: режим дня и отмеченные привычки (по умолчанию standard)', { date: z.string() }, (args) =>
    tools.getHabitDay({ date: args.date as string }),
  );
  reg('list_notes', 'Список заметок с поиском по заголовку/тексту (регистронезависимо), сортировка по updatedAt desc', {
    query: z.string().optional(),
    sphereId: z.string().optional(),
    goalId: z.string().optional(),
  }, (args) => tools.listNotes(args as never));
  reg('quarter_review', 'Квартальный обзор: статистика задач за квартал и прогресс целей', {
    year: z.number().int(),
    quarter: z.number().int(),
  }, (args) =>
    tools.quarterReview({ year: args.year as number, quarter: args.quarter as number }),
  );

  // ----- Spheres -----
  reg('create_sphere', 'Создать сферу жизни; цвет/узор по умолчанию подбираются из свободных', {
    name: z.string(),
    description: z.string().optional(),
    color: z.string().optional(),
    patternIndex: z.number().int().nonnegative().optional(),
    archived: z.boolean().optional(),
  }, (args) => tools.createSphere(args as never));
  reg('update_sphere', 'Обновить сферу по id (частично)', {
    id: z.string(),
    name: z.string().optional(),
    description: z.string().optional(),
    color: z.string().optional(),
    patternIndex: z.number().int().nonnegative().optional(),
    archived: z.boolean().optional(),
  }, (args) => tools.updateSphere(args as never));
  reg('archive_sphere', 'Архивировать сферу (обратимо: archived=false вернёт из архива)', {
    id: z.string(),
    archived: z.boolean().optional(),
  }, (args) => tools.archiveSphere({ id: args.id as string, archived: args.archived as boolean | undefined }));
  reg('delete_sphere', 'Удалить сферу каскадом: её цели-потомки, измерения, задачи; заметки отвязываются', { id: z.string() }, (args) =>
    tools.deleteSphere({ id: args.id as string }),
  );

  // ----- Goals -----
  reg('create_goal', 'Создать цель (обязательно title и sphereId или имя сферы); по умолчанию stages/quarter/active; для подцели горизонт берётся следующим за родителем', {
    title: z.string(),
    ...goalFields,
  }, (args) => tools.createGoal(args as never));
  reg('update_goal', 'Обновить цель по id (частично); parent/horizon/метрика/даты/этапы валидируются полностью', {
    id: z.string(),
    title: z.string().optional(),
    ...goalFields,
  }, (args) => tools.updateGoal(args as never));
  reg('delete_goal', 'Удалить цель каскадом: потомки, их измерения и задачи; заметки отвязываются', { id: z.string() }, (args) =>
    tools.deleteGoal({ id: args.id as string }),
  );

  // ----- Measurements -----
  reg('add_measurement', 'Добавить измерение к числовой цели (goalId, value, measuredOn YYYY-MM-DD, comment?)', {
    goalId: z.string(),
    value: z.number(),
    measuredOn: z.string(),
    comment: z.string().optional(),
  }, (args) => tools.addMeasurement(args as never));
  reg('update_measurement', 'Исправить измерение по id (value, measuredOn, comment)', {
    id: z.string(),
    value: z.number().optional(),
    measuredOn: z.string().optional(),
    comment: z.string().optional(),
  }, (args) => tools.updateMeasurement(args as never));
  reg('delete_measurement', 'Удалить измерение по id', { id: z.string() }, (args) =>
    tools.deleteMeasurement({ id: args.id as string }),
  );

  // ----- Tasks -----
  reg('create_task', 'Создать задачу (title, date YYYY-MM-DD; goalId?/sphereId?; если goalId задан без sphereId — сфера берётся из цели)', {
    title: z.string(),
    date: z.string(),
    description: z.string().optional(),
    goalId: z.string().nullable().optional(),
    sphereId: z.string().nullable().optional(),
    sphere: z.string().nullable().optional(),
  }, (args) => tools.createTask(args as never));
  reg('set_task_status', 'Изменить статус задачи: planned | done | cancelled (история сохраняется)', {
    id: z.string(),
    status: taskStatusSchema,
  }, (args) => tools.setTaskStatus({ id: args.id as string, status: args.status as never }));
  reg('reschedule_task', 'Перенести задачу на новую дату (date или newDate); выполненную задачу переносить нельзя', {
    id: z.string(),
    date: z.string().optional(),
    newDate: z.string().optional(),
  }, (args) => tools.rescheduleTask(args as never));
  reg('delete_task', 'Удалить задачу по id', { id: z.string() }, (args) =>
    tools.deleteTask({ id: args.id as string }),
  );

  // ----- Habits -----
  reg('create_habit', 'Создать привычку (name, description?, modes?: minimal|standard|intense; по умолчанию [standard])', {
    name: z.string(),
    description: z.string().optional(),
    modes: z.array(habitModeSchema).optional(),
  }, (args) => tools.createHabit(args as never));
  reg('update_habit', 'Обновить привычку по id (частично)', {
    id: z.string(),
    name: z.string().optional(),
    description: z.string().optional(),
    modes: z.array(habitModeSchema).optional(),
    archived: z.boolean().optional(),
  }, (args) => tools.updateHabit(args as never));
  reg('delete_habit', 'Удалить привычку и убрать её отметки из дней (сами дни сохраняются)', { id: z.string() }, (args) =>
    tools.deleteHabit({ id: args.id as string }),
  );
  reg('set_habit_mode', 'Установить режим дня привычек на дату (minimal|standard|intense); отметки сохраняются', {
    date: z.string(),
    mode: habitModeSchema,
  }, (args) => tools.setHabitMode({ date: args.date as string, mode: args.mode as never }));
  reg('set_habit_mark', 'Отметить/снять выполнение привычки на дату (completed: true|false)', {
    date: z.string(),
    habitId: z.string(),
    completed: z.boolean(),
  }, (args) =>
    tools.setHabitMark({
      date: args.date as string,
      habitId: args.habitId as string,
      completed: args.completed as boolean,
    }),
  );

  // ----- Notes -----
  reg('create_note', 'Создать заметку (title или body непустые; sphereId?/goalId? — id или имя сферы)', {
    title: z.string().optional(),
    body: z.string().optional(),
    sphereId: z.string().nullable().optional(),
    goalId: z.string().nullable().optional(),
  }, (args) => tools.createNote(args as never));
  reg('update_note', 'Обновить заметку по id (частично; sphereId/goalId=null отвязывает)', {
    id: z.string(),
    title: z.string().optional(),
    body: z.string().optional(),
    sphereId: z.string().nullable().optional(),
    goalId: z.string().nullable().optional(),
  }, (args) => tools.updateNote(args as never));
  reg('delete_note', 'Удалить заметку по id', { id: z.string() }, (args) =>
    tools.deleteNote({ id: args.id as string }),
  );

  // ----- Import -----
  server.registerTool(
    'import_state',
    {
      description:
        'Импортировать состояние целиком из JSON бэкапа (format=life-galaxy-backup, schemaVersion=1 или 2, data). Принимает объект бэкапа напрямую или {backup}. Ошибка валидации не меняет файл.',
      inputSchema: z
        .object({
          backup: z.unknown().optional(),
          raw: z.unknown().optional(),
          state: z.unknown().optional(),
        })
        .passthrough(),
    },
    (async (args: unknown): Promise<ToolResult> => {
      try {
        return ok(await tools.importState(args));
      } catch (error) {
        return fail(error);
      }
    }) as never,
  );

  return server;
}

async function main(): Promise<void> {
  const store = new FileStore();
  try {
    await store.ensureFile();
  } catch {
    // An existing invalid data file surfaces a readable error on each tool call.
  }
  const server = createAgentServer(store);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Ошибка запуска MCP-сервера: ${message}\n`);
  process.exitCode = 1;
});
