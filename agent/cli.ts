import { readFile } from 'node:fs/promises';
import type { GoalStatus, TaskStatus } from '../src/domain';
import { FileStore } from './fileStore';
import { AgentTools } from './tools';
import type { CreateGoalInput, CreateNoteInput, CreateTaskInput } from './tools';

interface ParsedArgs {
  positional: string[];
  flags: Record<string, string | true>;
}

function parseArgs(argv: string[]): ParsedArgs {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '-h') {
      flags.h = true;
    } else if (arg.startsWith('--')) {
      const body = arg.slice(2);
      const eq = body.indexOf('=');
      if (eq >= 0) {
        flags[body.slice(0, eq)] = body.slice(eq + 1);
      } else {
        const next = argv[i + 1];
        if (next !== undefined && !next.startsWith('--')) {
          flags[body] = next;
          i += 1;
        } else {
          flags[body] = true;
        }
      }
    } else {
      positional.push(arg);
    }
  }
  return { positional, flags };
}

function str(flags: Record<string, string | true>, ...names: string[]): string | undefined {
  for (const name of names) {
    const value = flags[name];
    if (typeof value === 'string') return value;
  }
  return undefined;
}

function num(flags: Record<string, string | true>, name: string): number | undefined {
  const raw = str(flags, name);
  if (raw === undefined) return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`Поле --${name} должно быть числом`);
  return value;
}

function parseJsonFlag(flags: Record<string, string | true>): Record<string, unknown> | null {
  const raw = str(flags, 'json', 'input');
  if (raw === undefined) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      throw new Error('JSON должен быть объектом');
    }
    return parsed as Record<string, unknown>;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`Некорректный JSON в --json: ${message}`);
  }
}

const USAGE = `Life Galaxy agent CLI
Команды:
  overview [--date YYYY-MM-DD]
  get
  spheres list
  goals list [--sphere <id|имя>] [--status active|completed|archived|reserve]
  goals add --title T (--sphere <id|имя> | --sphere-id ID) [--parent ID] [--horizon H]
            [--metric-type numeric|stages] [--baseline N --target N] [--direction increase|decrease]
            [--unit U] [--start-date YYYY-MM-DD] [--target-date YYYY-MM-DD] [--status S]
            [--json '<объект>']
  tasks list [--date D] [--from D] [--to D] [--status planned|done|cancelled] [--goal-id G] [--sphere-id S]
  tasks add --title T --date D [--description D] [--goal-id G] [--sphere-id S] [--json '<объект>']
  tasks status --id ID --status planned|done|cancelled
  notes list [--query Q]
  notes add --title T --body B [--sphere-id S] [--goal-id G]
  notes search <query> | --query Q
  measurements add --goal-id G --value N --measured-on YYYY-MM-DD [--comment C]
  measurements list [--goal-id G]
  import <file.json>
Данные: LIFE_GALAXY_DATA или <repo>/data/life-galaxy.json`;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.flags.help !== undefined || args.flags.h !== undefined) {
    process.stdout.write(`${USAGE}\n`);
    return;
  }
  if (args.positional.length === 0) {
    throw new Error('Не указана команда. Используйте --help');
  }
  if (args.positional[0] === 'help') {
    process.stdout.write(`${USAGE}\n`);
    return;
  }

  const tools = new AgentTools(new FileStore());
  const [command, subcommand, ...rest] = args.positional;
  const { flags } = args;
  let result: unknown;

  switch (command) {
    case 'overview':
      result = await tools.getOverview({ date: str(flags, 'date') });
      break;
    case 'get':
      result = await tools.getState();
      break;
    case 'spheres':
      if (subcommand !== 'list') throw new Error('Использование: spheres list');
      result = await tools.listSpheres();
      break;
    case 'goals': {
      if (subcommand === 'list') {
        result = await tools.listGoals({
          sphere: str(flags, 'sphere'),
          sphereId: str(flags, 'sphere-id', 'sphereId'),
          status: str(flags, 'status') as GoalStatus | undefined,
        });
      } else if (subcommand === 'add') {
        const json = parseJsonFlag(flags);
        if (json) {
          result = await tools.createGoal(json as unknown as CreateGoalInput);
        } else {
          const title = str(flags, 'title');
          if (title === undefined) throw new Error('Укажите --title');
          const baseline = num(flags, 'baseline');
          const target = num(flags, 'target');
          const input: CreateGoalInput = {
            title,
            sphere: str(flags, 'sphere'),
            sphereId: str(flags, 'sphere-id', 'sphereId') ?? str(flags, 'sphere'),
            parentId: str(flags, 'parent', 'parent-id', 'parentId') ?? null,
            horizon: str(flags, 'horizon') as CreateGoalInput['horizon'],
            description: str(flags, 'description'),
            reason: str(flags, 'reason'),
            startState: str(flags, 'start-state', 'startState'),
            targetState: str(flags, 'target-state', 'targetState'),
            metricType: str(flags, 'metric-type', 'metricType') as CreateGoalInput['metricType'],
            unit: str(flags, 'unit'),
            direction: str(flags, 'direction') as CreateGoalInput['direction'],
            baseline,
            target,
            startDate: str(flags, 'start-date', 'startDate') ?? null,
            targetDate: str(flags, 'target-date', 'targetDate') ?? null,
            status: str(flags, 'status') as CreateGoalInput['status'],
          };
          result = await tools.createGoal(input);
        }
      } else {
        throw new Error('Использование: goals list | goals add');
      }
      break;
    }
    case 'tasks': {
      if (subcommand === 'list') {
        result = await tools.listTasks({
          date: str(flags, 'date'),
          from: str(flags, 'from'),
          to: str(flags, 'to'),
          status: str(flags, 'status') as TaskStatus | undefined,
          goalId: str(flags, 'goal-id', 'goalId'),
          sphereId: str(flags, 'sphere-id', 'sphereId'),
          sphere: str(flags, 'sphere'),
        });
      } else if (subcommand === 'add') {
        const json = parseJsonFlag(flags);
        if (json) {
          result = await tools.createTask(json as unknown as CreateTaskInput);
        } else {
          const title = str(flags, 'title');
          const date = str(flags, 'date');
          if (title === undefined) throw new Error('Укажите --title');
          if (date === undefined) throw new Error('Укажите --date YYYY-MM-DD');
          result = await tools.createTask({
            title,
            date,
            description: str(flags, 'description'),
            goalId: str(flags, 'goal-id', 'goalId') ?? null,
            sphereId: str(flags, 'sphere-id', 'sphereId') ?? null,
            sphere: str(flags, 'sphere') ?? null,
          });
        }
      } else if (subcommand === 'status') {
        const id = str(flags, 'id');
        const status = str(flags, 'status');
        if (id === undefined) throw new Error('Укажите --id');
        if (status === undefined) throw new Error('Укажите --status');
        result = await tools.setTaskStatus({ id, status: status as TaskStatus });
      } else {
        throw new Error('Использование: tasks list | tasks add | tasks status');
      }
      break;
    }
    case 'notes': {
      if (subcommand === 'list') {
        result = await tools.listNotes({
          query: str(flags, 'query'),
          sphereId: str(flags, 'sphere-id', 'sphereId'),
          goalId: str(flags, 'goal-id', 'goalId'),
        });
      } else if (subcommand === 'add') {
        const input: CreateNoteInput = {
          title: str(flags, 'title'),
          body: str(flags, 'body', 'text'),
          sphereId: str(flags, 'sphere-id', 'sphereId') ?? null,
          goalId: str(flags, 'goal-id', 'goalId') ?? null,
        };
        result = await tools.createNote(input);
      } else if (subcommand === 'search') {
        const query = str(flags, 'query') ?? rest[0] ?? '';
        result = await tools.listNotes({ query });
      } else {
        throw new Error('Использование: notes list | notes add | notes search <query>');
      }
      break;
    }
    case 'measurements': {
      if (subcommand === 'add') {
        const goalId = str(flags, 'goal-id', 'goalId');
        if (goalId === undefined) throw new Error('Укажите --goal-id');
        const value = num(flags, 'value');
        if (value === undefined) throw new Error('Укажите --value');
        const measuredOn = str(flags, 'measured-on', 'measuredOn');
        if (measuredOn === undefined) throw new Error('Укажите --measured-on YYYY-MM-DD');
        result = await tools.addMeasurement({
          goalId,
          value,
          measuredOn,
          comment: str(flags, 'comment'),
        });
      } else if (subcommand === 'list') {
        result = await tools.listMeasurements({
          goalId: str(flags, 'goal-id', 'goalId'),
        });
      } else {
        throw new Error('Использование: measurements add | measurements list');
      }
      break;
    }
    case 'import': {
      const file = subcommand ?? str(flags, 'file');
      if (!file) throw new Error('Использование: import <file.json>');
      const text = await readFile(file, 'utf8');
      result = await tools.importState(text);
      break;
    }
    default:
      throw new Error(`Неизвестная команда: ${command}. Используйте --help`);
  }

  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}

main().catch((error: unknown) => {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`Ошибка: ${message}\n`);
  process.exitCode = 1;
});
