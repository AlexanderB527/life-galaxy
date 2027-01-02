import { plannerInstructions } from './plannerInstructions';
import { addDays, computeGoalProgress, createLifeEvent, getLatestMeasurement, isGoalScheduled, isValidDateKey, plannedGoalStart, newId, type DailyGoalDraft, type DataSnapshot, type DateKey, type Goal, type Task } from '../../domain';
import { prepareChange, scopeVersion, type PlannerChange } from '../../domain/plannerChanges';
import { getPlannerInstruction } from './plannerClient';

export type Proposal = DailyGoalDraft & { fromReserve?: boolean };
export type PlannerRun = { id: string; scopeId: string; date: DateKey; reserveIds: string[]; adviceOnly?: boolean; goalIds?: string[]; version?: string; checkIn?: boolean; batchScopes?: { id: string; version: string }[] };
export type Message = { role: 'user' | 'assistant'; text: string };
export type Conversation = {
  messages: Message[];
  draft: Proposal | null;
  pending: PlannerRun | null;
  input: string;
};

const prefix = 'life-galaxy.daily-agent.';
const oldRequest = prefix + 'request';
const oldProposal = prefix + 'proposal';
const memoryKey = prefix + 'memory';

export function readMemory(): string {
  const saved = read(memoryKey);
  return typeof saved === 'string' ? saved.slice(0, 1000) : '';
}

export function saveMemory(value: string) {
  if (value) localStorage.setItem(memoryKey, JSON.stringify(value));
  else localStorage.removeItem(memoryKey);
}

function read(key: string) {
  try {
    return JSON.parse(localStorage.getItem(key) ?? 'null');
  } catch {
    return null;
  }
}

function validRun(run: PlannerRun | null): run is PlannerRun {
  return typeof run?.id === 'string' && typeof run.scopeId === 'string' &&
    typeof run.date === 'string' && Array.isArray(run.reserveIds) &&
    run.reserveIds.every((id) => typeof id === 'string');
}

export function conversationKey(sphereId: string, date: DateKey, level = 'sphere') {
  return prefix + 'chat.' + date + '.' + sphereId + (level === 'sphere' ? '' : '.' + level);
}

export function readConversation(sphereId: string, date: DateKey, form = false, level = 'sphere'): Conversation {
  const thread = read(conversationKey(sphereId, date, level));
  const saved = form ? thread?.form : thread;
  const history: Message[] = Array.isArray(thread?.messages) ? thread.messages : [];
  const draft = saved?.draft ?? (!form && level === 'sphere' && read(oldProposal));
  const pending = saved?.pending ?? (!form && level === 'sphere' && read(oldRequest));
  return {
    input: typeof saved?.input === 'string' ? saved.input : '',
    messages: history.filter((m) => (m?.role === 'assistant' || m?.role === 'user') && typeof m.text === 'string').slice(-60),
    draft: draft?.sphereId === sphereId && typeof draft.id === 'string' &&
      typeof draft.title === 'string' && typeof draft.date === 'string' && isValidDateKey(draft.date) &&
      typeof draft.subgoal === 'string' && typeof draft.task === 'string' &&
      (draft.status === 'active' || draft.status === 'reserve') ? draft : null,
    pending: validRun(pending) ? pending : null,
  };
}

export function writeConversation(key: string, chat: Conversation, previous: Conversation, form: boolean) {
  const saved = read(key);
  // Share the transcript, keeping an in-flight form request separate from the chat draft.
  const next = form ? {
    ...saved, messages: chat.messages,
    form: chat.pending ? { pending: chat.pending, draft: chat.draft } : undefined,
  } : { ...chat, form: saved?.form };
  localStorage.setItem(key, JSON.stringify(next));
  if (previous.pending && read(oldRequest)?.id === previous.pending.id) localStorage.removeItem(oldRequest);
  if (previous.draft && read(oldProposal)?.id === previous.draft.id) localStorage.removeItem(oldProposal);
}

export function emptyDraft(sphereId: string, date: DateKey): Proposal {
  return { id: newId(), sphereId, date, title: '', task: '', subgoal: '', status: 'active' };
}

export function activateDraft(goal: Goal, tasks: Task[], date: DateKey): Proposal {
  return {
    id: goal.id, title: goal.title, status: 'active', fromReserve: true,
    expectedUpdatedAt: goal.updatedAt, sphereId: goal.sphereId, date,
    subgoal: goal.stages[0]?.title ?? '',
    task: tasks.find((task) => task.goalId === goal.id)?.title ?? goal.dailyTaskTitle ?? '',
  };
}

export type PlannerContext = {
  checkIn?: boolean;
  sphereId: string;
  sphere: string;
  date: DateKey;
  active: Goal[];
  completed: Goal[];
  reserve: Goal[];
  strategy?: Goal[];
  data?: DataSnapshot;
  level?: string;
  focusId?: string;
  memory?: string;
  overview?: string[];
  tasks: Task[];
};

export type Answer = { reply: string; draft?: Proposal; change?: PlannerChange | PlannerChange[] };

export function scopedGoals(context: Pick<PlannerContext, 'data' | 'sphereId' | 'focusId' | 'level' | 'strategy'>) {
  const { data, sphereId, focusId, level } = context;
  if (!data) return context.strategy ?? [];
  return data.goals.filter(g => g.sphereId === sphereId && (focusId
    ? g.id === focusId || g.parentId === focusId
    : level !== 'arm' || g.status === 'reserve' || g.status === 'completed'))
    .sort((a, b) => Number(b.id === focusId) - Number(a.id === focusId) ||
      Number(b.status === 'active') - Number(a.status === 'active'));
}

export function progressReport(context: PlannerContext) {
  if (context.overview) return context.overview.join('\n');
  const goals = scopedGoals(context);
  return goals.map(g => {
    const progress = computeGoalProgress(g, context.data?.measurements ?? []);
    const tasks = context.tasks.filter(t => t.goalId === g.id && t.status !== 'cancelled');
    const status = { active: 'в работе', archived: 'архив', reserve: 'резерв', completed: 'выполнена' }[g.status];
    const late = g.status === 'active' && g.targetDate && g.targetDate < context.date;
    return '• ' + g.title + ' · ' + status + (g.targetDate ? ' · ' + (late ? 'просрочено ' : 'до ') + g.targetDate : '') +
      '\nРезультат — ' + (progress ? Math.round(progress.percent) + '%' : 'нет данных') +
      (tasks.length ? ' · Задачи ' + tasks.filter(t => t.status === 'done').length + '/' + tasks.length : '');
  }).join('\n\n') || 'Здесь ещё нет целей.';
}

function suggestions(title: string) {
  if (/шаг|ходьб|гуля|прогул/i.test(title)) {
    return { subgoal: 'Пройти полпути до обеда', task: 'Выйти на прогулку после завтрака' };
  }
  if (/книг|чита|проче/i.test(title)) {
    return { subgoal: 'Прочитать первые пять страниц', task: 'Открыть книгу и поставить таймер на 15 минут' };
  }
  if (/бюджет|расход|финанс/i.test(title)) {
    return { subgoal: 'Собрать расходы за день', task: 'Открыть историю операций и выписать суммы' };
  }
  if (/размин|заряд|тренир/i.test(title)) {
    return { subgoal: 'Выполнить первый подход', task: 'Подготовить место и начать с разминки' };
  }
  return { subgoal: 'Выполнить первую часть и записать результат', task: 'Выделить 15 минут на первый шаг по цели «' + title + '»' };
}

export function localAnswer(text: string, chat: Conversation, context: PlannerContext): Answer {
  const { active, completed, reserve, tasks, date, sphereId } = context;
  const draft = chat.draft;
  if (/^(прогресс целей|как продвигаются цели|отчёт по целям|мои цели)/i.test(text)) {
    return { reply: progressReport(context) };
  }
  if (/квартал|структурир|долгосрочн|приоритет|стратеги/i.test(text) && !/^(?:задача|подцель|название):/i.test(text)) {
    const strategy = context.strategy ?? [];
    const quarterly = strategy.filter(g => g.horizon === 'quarter');
    const options = (quarterly.length ? quarterly : strategy.filter(g => g.horizon === 'year')).slice(0, 3);
    const rows = options.map(goal => {
      const step = goal.stages.find(stage => !stage.completed)?.title;
      const metric = goal.metricType === 'numeric' && goal.target !== null
        ? 'Ориентир — ' + goal.target + ' ' + goal.unit : step ? 'Следующий этап — ' + step : 'Уточните критерий готовности';
      return '• ' + goal.title + '. ' + metric.trim() + '.';
    });
    return { reply: [
      'Для сферы «' + context.sphere + '» выберите один результат, который за три месяца приблизит вас к годовой цели.',
      ...rows,
      'Первый месяц — определить исходную точку и проверить подход. Второй — выполнить основную часть. Третий — сравнить результат с критерием и скорректировать план.',
      'Начните с вопроса «По какому факту я пойму, что цель достигнута?» Запишите ответ и выберите одно действие на неделю.',
    ].join('\n\n') };
  }
  if (/план на день|обзор|осталось|статус|что сегодня|прогресс/i.test(text)) {
    const rows = active.map((goal) => {
      const remaining = tasks.filter((task) => task.goalId === goal.id && task.status === 'planned');
      return goal.title + ' — ' + (remaining.map((task) => task.title).join(', ') || 'проверьте результат цели');
    });
    return { reply: ['В работе — ' + active.length + ', выполнено — ' + completed.length + '.', ...rows].join('\n') };
  }
  if (/из резерва|что в резерве/i.test(text)) {
    if (draft) return { reply: 'Сначала примените или отклоните текущий черновик.' };
    if (!reserve.length) return { reply: 'В этой сфере пока нет резервных целей.' };
    return { reply: 'Предлагаю вернуть в работу «' + reserve[0].title + '».', draft: activateDraft(reserve[0], tasks, date) };
  }
  const create = /^(?:хочу|добавь|добавить|создай|создать|запланируй|цель|помоги (?:создать|сформулировать|поставить) цель)(?:\s+|[:—-]\s*|$)/i;
  const question = 'Какого результата вы хотите достичь за день?';
  if (draft) {
    if (/^(с чего начать|что делать дальше|какой первый шаг)/i.test(text)) {
      if (!draft.title.trim()) return { reply: question };
      const task = draft.task.trim() || suggestions(draft.title).task;
      return { reply: 'Первый шаг — ' + task + '.' + (draft.subgoal ? ' Затем проверьте подцель «' + draft.subgoal + '».' : '') };
    }
    const edit = text.match(/^(?:(?:измени|поменяй|замени|уточни)\s+(?:только\s+)?)?(подцель|задач[ау]|название|дат[ау])(?:\s+на\s+|\s*[:—-]\s*|\s+)(.+)$/i);
    if (edit) {
      const field = edit[1].toLowerCase();
      const value = edit[2].trim();
      if (field.startsWith('дат')) {
        const next = value === 'завтра' ? addDays(date, 1) : value === 'сегодня' ? date : value;
        if (!isValidDateKey(next)) return { reply: 'Укажите дату в формате ГГГГ-ММ-ДД или напишите «Дата: завтра».' };
        return { reply: 'Обновил дату в черновике.', draft: { ...draft, date: next } };
      }
      const key = field === 'подцель' ? 'subgoal' : field === 'название' ? 'title' : 'task';
      return { reply: 'Обновил черновик.', draft: { ...draft, [key]: value } };
    }
    if (/предложи|помоги|заполни/i.test(text)) {
      if (!draft.title.trim()) return { reply: question };
      const next = suggestions(draft.title);
      return {
        reply: 'Предложил первые шаги. Любое поле можно отредактировать.',
        draft: { ...draft, subgoal: draft.subgoal || next.subgoal, task: draft.task || next.task },
      };
    }
    if (draft.title.trim()) return { reply: 'Что поправить? Напишите «Задача: …», «Подцель: …», «Название: …» или «Дата: завтра».' };
  }
  const previous = chat.messages.at(-1)?.text;
  if (draft || create.test(text) || previous === question) {
    const title = text.replace(create, '').replace(/^(?:цель(?: на (?:день|сегодня))?\s*[:«–—-]?\s*)?/i, '').replace(/^на сегодня\s+/i, '').replace(/»$/, '').trim();
    if (!title) return { reply: question };
    if (/^(?:больше (?:двигаться|читать|гулять)|заняться (?:спортом|здоровьем)|улучшить здоровье|быть активнее)[.!]?$/i.test(title)) {
      return { reply: question };
    }
    const next = suggestions(title);
    return {
      reply: 'Подготовил черновик «' + title + '». Что уточнить?',
      draft: { ...(draft ?? emptyDraft(sphereId, date)), title,
        subgoal: draft?.subgoal || next.subgoal, task: draft?.task || next.task },
    };
  }
  return { reply: 'Локальные команды поддерживают план дня, обзор квартала и черновики целей. Для свободного диалога доступен OpenCode Go в локальном приложении на ПК.' };
}

export function buildPreview(text: string, chat: Conversation, context: PlannerContext, includeGoals: boolean, includeHistory: boolean, includeDraft: boolean) {
  const { sphere, sphereId, date, tasks } = context;
  const scoped = includeGoals ? scopedGoals(context) : [];
  const available = includeGoals && context.level === 'galaxy' && context.data
    ? [...scoped, ...context.data.goals.filter(goal => goal.sphereId !== sphereId &&
      goal.status !== 'archived' && context.data?.spheres.some(item => item.id === goal.sphereId && !item.archived))]
    : scoped;
  const catalog = available.slice(0, 24);
  const reserve = context.reserve.filter(g => catalog.some(item => item.id === g.id));
  const draft = includeDraft ? chat.draft : null;
  const adviceOnly = Boolean(chat.draft && !includeDraft);
  const measurements = context.data?.measurements ?? [];
  const data = context.data;
  const batchSpheres = !chat.draft && (context.level === 'galaxy' || context.level === 'sphere' || context.level === 'goal')
    ? data?.spheres.filter(item => !item.archived && (context.level === 'galaxy' || item.id === sphereId)) ?? [] : [];
  const payload = {
    instruction: getPlannerInstruction() || undefined,
    sphere, date, restDay: context.data?.notes.some(note => note.journalKind === 'rest' && note.occurredOn === date) || undefined, level: context.level, checkIn: context.checkIn || undefined, memory: context.memory || undefined,
    spheres: batchSpheres.length ? batchSpheres.map((item, index) => ({ index, name: item.name })) : undefined,
    overview: includeGoals ? context.overview : undefined,
    history: includeHistory ? chat.messages.slice(-6).map((m, i, history) => ({
      role: m.role, text: m.text.slice(0, i === history.length - 1 ? 1800 : m.role === 'user' && batchSpheres.length ? 1000 : 400),
    })) : undefined,
    draft: draft && { title: draft.title, date: draft.date, subgoal: draft.subgoal, task: draft.task, status: draft.status },
    goals: catalog.length ? catalog.map((g, index) => {
      const parent = catalog.findIndex(p => p.id === g.parentId);
      const reserveIndex = reserve.indexOf(g);
      const linked = tasks.filter(t => t.goalId === g.id).slice(0, 5);
      const stages = g.stages.slice(0, 8);
      const progress = computeGoalProgress(g, measurements);
      return {
        index, sphere: context.level === 'galaxy' ? context.data?.spheres.find(item => item.id === g.sphereId)?.name : undefined, parent: parent < 0 ? undefined : parent, horizon: g.horizon, status: isGoalScheduled(g, date) ? 'scheduled' : g.status,
        focus: g.id === context.focusId || undefined, reserveIndex: reserveIndex < 0 ? undefined : reserveIndex,
        title: g.title.slice(0, 100), start: plannedGoalStart(g) ?? undefined, due: g.targetDate ?? undefined,
        target: g.metricType === 'numeric' ? [g.target, g.unit.slice(0, 30)] : undefined,
        latest: getLatestMeasurement(g.id, measurements)?.value,
        percent: progress ? Math.round(progress.percent) : null,
        stages: stages.length ? stages.map(s => [s.title.slice(0, 64), s.completed]) : undefined,
        tasks: linked.length ? linked.map(t => [t.title.slice(0, 80), t.date, t.status]) : undefined,
      };
    }) : undefined,
    request: text,
  };
  const id = newId();
  const instructions = plannerInstructions(adviceOnly, !draft && includeGoals, batchSpheres.length > 0, Boolean(context.checkIn));
  const render = () => instructions + '\n' + JSON.stringify(payload, null, 1);
  let prompt = render();
  const tooLarge = () => new TextEncoder().encode(JSON.stringify({ id, prompt })).length > 16_384;
  const originalHistory = payload.history?.length ?? 0;
  while (tooLarge() && payload.history && payload.history.length > 2) {
    payload.history.splice(0, 2);
    prompt = render();
  }
  while (tooLarge() && payload.goals && payload.goals.length > 1) {
    payload.goals.pop();
    catalog.pop();
    prompt = render();
  }
  const goalIds = catalog.map(g => g.id);
  const { instruction, request, ...sentContext } = payload;
  return {
    run: { id, scopeId: sphereId, date, checkIn: context.checkIn, reserveIds: reserve.map(g => goalIds.includes(g.id) ? g.id : ''), adviceOnly, goalIds,
      batchScopes: data && batchSpheres.length ? batchSpheres.map(item => ({ id: item.id, version: scopeVersion(data, item.id) })) : undefined,
      version: includeGoals && context.data ? scopeVersion(context.data, sphereId) : undefined },
    reduced: (payload.history?.length ?? 0) < originalHistory || available.length > catalog.length,
    prompt,
    message: request,
    context: sentContext,
    hasCustomInstruction: Boolean(instruction),
  };
}

export function parseAnswer(text: string, run: PlannerRun, draft: Proposal | null, context: PlannerContext): Answer {
  if (/<\/?(?:[｜|]+DSML|tool_call|function_calls)/i.test(text)) {
    return { reply: 'Модель вернула служебные команды вместо ответа. Команды не выполнялись. Черновик не изменён.' };
  }
  let result;
  try {
    result = JSON.parse(text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, ''));
  } catch {
    return { reply: text };
  }
  const reply = typeof result?.reply === 'string' ? result.reply : '';
  if (run.scopeId !== context.sphereId || run.date !== context.date) {
    return { reply: reply || 'Ответ относится к другой сфере или дате.' };
  }
  if (run.adviceOnly) return { reply: reply || 'Попросите совет без изменения черновика.' };
  if (result?.checkInUpdates !== undefined && run.checkIn && context.data && run.batchScopes && run.goalIds) {
    const data = context.data;
    const items = result.checkInUpdates;
    if (!Array.isArray(items) || !items.length || items.length > 12) {
      return { reply: 'За один обзор можно предложить до двенадцати событий, отметок и измерений.' };
    }
    const staged = { ...data, goals: [...data.goals], tasks: [...data.tasks] };
    try {
      const changes: PlannerChange[] = [];
      for (const item of items) {
        if (item?.type === 'lifeEvent') {
          const scope = Number.isInteger(item.sphere) ? run.batchScopes[item.sphere] : undefined;
          const sphere = data.spheres.find(entry => entry.id === scope?.id && !entry.archived);
          if (!scope || !sphere) throw Error('Уточните сферу события.');
          if (scopeVersion(data, scope.id) !== scope.version) throw Error('Данные изменились. Обновите запрос.');
          const date = item.date ?? run.date;
          if (typeof date !== 'string' || !isValidDateKey(date) || typeof item.title !== 'string') {
            throw Error('Уточните дату и описание события.');
          }
          const note = createLifeEvent(scope.id, date, item.title, typeof item.body === 'string' ? item.body.slice(0, 1000) : '');
          changes.push({ sphereId: scope.id, version: scope.version, note,
            summary: [sphere.name, 'Событие · ' + note.title + ' · ' + date, ...(note.body ? [note.body] : [])] });
          continue;
        }
        const goalId = Number.isInteger(item?.index) ? run.goalIds[item.index] : undefined;
        const goal = data.goals.find(goal => goal.id === goalId);
        const scope = run.batchScopes.find(entry => entry.id === goal?.sphereId);
        if (!scope) throw Error('Уточните, к какой цели относится результат.');
        if (scopeVersion(data, scope.id) !== scope.version) throw Error('Данные изменились. Обновите запрос.');
        const isMark = (item.type === 'stage' || item.type === 'task') &&
          Number.isInteger(item[item.type]) && item.done === true;
        if (item.type !== 'measure' && !isMark) {
          throw Error('В обзоре можно отмечать выполненные этапы и задачи и записывать измерения.');
        }
        const change = prepareChange({ ...item, date: item.type === 'measure' ? run.date : undefined },
          staged, scope.id, run.date, run.goalIds);
        changes.push({ ...change, version: scope.version });
        if (change.goal) staged.goals[staged.goals.findIndex(goal => goal.id === change.goal?.id)] = change.goal;
        if (change.task) staged.tasks[staged.tasks.findIndex(task => task.id === change.task?.id)] = change.task;
      }
      return { reply: reply || 'Проверьте итоги перед сохранением.', change: changes };
    } catch (reason) {
      return { reply: reason instanceof Error ? reason.message : 'Уточните итоги дня.' };
    }
  }
  if (run.checkIn) return { reply: reply || 'Расскажите, что произошло за день.' };
  if (result?.newGoals !== undefined && !draft && context.data && run.batchScopes) {
    const { data } = context;
    const items = result.newGoals;
    if (!Array.isArray(items) || !items.length || items.length > 8) {
      return { reply: 'За один раз можно предложить от одной до восьми целей.' };
    }
    try {
      const changes: PlannerChange[] = [];
      const stagedGoals: Goal[] = [...data.goals];
      for (const item of items) {
        const scope = Number.isInteger(item?.sphere) ? run.batchScopes?.[item.sphere] : undefined;
        if (!scope) throw Error('Уточните сферу для каждой цели.');
        if (scopeVersion(data, scope.id) !== scope.version) throw Error('Данные изменились. Обновите запрос.');
        const offeredIds = [...(run.goalIds ?? [])];
        let parent = item.parent;
        if (item.parentInBatch !== undefined) {
          const earlier = Number.isInteger(item.parentInBatch) ? changes[item.parentInBatch]?.goal : undefined;
          if (!earlier || earlier.sphereId !== scope.id || parent != null) {
            throw Error('Родитель в этой сфере должен стоять раньше подцели в предложении.');
          }
          parent = offeredIds.push(earlier.id) - 1;
        }
        const change = prepareChange({ ...item, type: 'create', parent }, { ...data, goals: stagedGoals }, scope.id, context.date, offeredIds);
        changes.push({ ...change, version: scope.version });
        if (change.goal) stagedGoals.push(change.goal);
      }
      return { reply: reply || 'Проверьте цели перед сохранением.', change: changes };
    } catch (reason) {
      return { reply: reason instanceof Error ? reason.message : 'Уточните цели.' };
    }
  }
  if (result?.action && !draft && context.data && run.goalIds && run.version) {
    if (run.version !== scopeVersion(context.data, context.sphereId)) return { reply: 'Данные изменились. Обновите запрос.' };
    try {
      const change = prepareChange(result.action, context.data, context.sphereId, context.date, run.goalIds);
      return { reply: 'Проверьте предложение. Изменения ещё не сохранены.', change };
    } catch (reason) {
      return { reply: reason instanceof Error ? reason.message : 'Уточните действие.' };
    }
  }
  const goal = result?.goal;
  if (goal && typeof goal === 'object' && !Array.isArray(goal)) {
    const next = { ...(draft ?? emptyDraft(run.scopeId, run.date)) };
    for (const field of ['title', 'subgoal', 'task'] as const) {
      if (typeof goal[field] === 'string' && goal[field].trim()) next[field] = goal[field].trim().slice(0, 300);
    }
    if (typeof goal.date === 'string' && isValidDateKey(goal.date)) next.date = goal.date;
    if (next.title.trim()) return { reply: reply || 'Проверьте черновик.', draft: next };
  }
  if (!draft && Number.isInteger(result?.reserveIndex)) {
    const goal = context.reserve.find((item) => item.id === run.reserveIds[result.reserveIndex]);
    if (goal) return { reply: reply || 'Проверьте цель из резерва.', draft: activateDraft(goal, context.tasks, run.date) };
    return { reply: 'Резерв изменился. Запросите актуальный вариант.' };
  }
  return { reply: reply || 'Не удалось разобрать предложение. Уточните запрос.' };
}
